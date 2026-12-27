import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import prisma from '../src/config/database.js';
import { signAccessToken } from '../src/utils/jwt.util.js';
import ExcelJS from 'exceljs';

const redisStub = {
  isOpen: false, isReady: false,
  connect: async () => {}, get: async () => null, set: async () => 'OK',
  del: async () => 0, eval: async () => null, incrBy: async () => 0,
  expire: async () => true, quit: async () => {},
};

mock.module('../src/services/cache/redis-cache.js', {
  namedExports: {
    getCachedJson: async () => null, setCachedJson: async () => false,
    deleteCachedJson: async () => {}, closeRedisCache: async () => {},
    incrementRateLimitCounter: async () => null, decrementRateLimitCounter: async () => false,
    resetRateLimitCounter: async () => false,
  },
});
mock.module('../src/config/redis.js', {
  defaultExport: redisStub, namedExports: { redis: redisStub },
});

delete process.env.PORT;

let app, server, baseUrl;

before(async () => {
  const mod = await import('../src/app.js');
  app = mod.default || mod.app;
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await prisma.$disconnect();
});

beforeEach(async () => {
  await prisma.marketListing.deleteMany({});
  await prisma.marketProduct.deleteMany({});
  await prisma.marketStore.deleteMany({});
  await prisma.marketCategory.deleteMany({});
  await prisma.marketExcelFile.deleteMany({});
});

async function getSuperAdmin() {
  let u = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' } });
  if (!u) u = await prisma.user.create({ data: { email: `sa-${Date.now()}@example.com`, password: 'x', name: 'SA', role: 'SUPER_ADMIN' } });
  return u;
}

async function getNormalUser() {
  return prisma.user.create({ data: { email: `nu-${Date.now()}@example.com`, password: 'x', name: 'NU', role: 'USER' } });
}

test('sync updates product price from stored Excel', async () => {
  const admin = await getSuperAdmin();
  const token = signAccessToken({ sub: admin.id, role: admin.role, tokenVersion: admin.tokenVersion });
  const cat = await prisma.marketCategory.create({ data: { name: 'Cat', slug: `cat-${Date.now()}` } });
  const store = await prisma.marketStore.create({ data: { code: 'SYNCSTORE', name: 'Sync Store', slug: `ss-${Date.now()}`, status: 'APPROVED', ownerUserId: admin.id } });
  const product = await prisma.marketProduct.create({ data: { code: 'SYNC-P1', name: 'Sync Product', isActive: true, images: [], ownerStoreId: store.id, categoryId: cat.id } });
  await prisma.marketListing.create({ data: { productId: product.id, storeId: store.id, price: 100, currency: 'IRR', status: 'ACTIVE', inventoryQuantity: 5, priceVerified: true } });

  // store excel with updated price
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('SYNCSTORE');
  ws.addRow(['کد کالا', 'نام کالا', 'برند', 'توضیحات تکمیلی', 'قیمت', 'عکس کالا', 'تعداد موجود']);
  ws.addRow(['SYNC-P1', 'Sync Product', 'B', 'desc', 500, 'img.jpg', 7]);
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  await prisma.marketExcelFile.create({ data: { fileName: 't.xlsx', content: buf } });

  const res = await fetch(`${baseUrl}/api/v1/market/admin/excel/sync`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  assert.equal(res.status, 200);

  const listing = await prisma.marketListing.findFirst({ where: { productId: product.id } });
  assert.equal(Number(listing.price), 500);
  assert.equal(listing.inventoryQuantity, 7);

  // idempotency: run sync again, no duplicates
  const beforeCount = await prisma.marketProduct.count();
  const res2 = await fetch(`${baseUrl}/api/v1/market/admin/excel/sync`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  assert.equal(res2.status, 200);
  const afterCount = await prisma.marketProduct.count();
  assert.equal(afterCount, beforeCount);
});

test('normal user gets 403 on excel sync', async () => {
  const u = await getNormalUser();
  const token = signAccessToken({ sub: u.id, role: u.role, tokenVersion: u.tokenVersion });
  const res = await fetch(`${baseUrl}/api/v1/market/admin/excel/sync`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  assert.equal(res.status, 403);
});

test('normal user gets 403 on excel regenerate', async () => {
  const u = await getNormalUser();
  const token = signAccessToken({ sub: u.id, role: u.role, tokenVersion: u.tokenVersion });
  const res = await fetch(`${baseUrl}/api/v1/market/admin/excel/regenerate`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  assert.equal(res.status, 403);
});

test('normal user gets 403 on excel upload', async () => {
  const u = await getNormalUser();
  const token = signAccessToken({ sub: u.id, role: u.role, tokenVersion: u.tokenVersion });
  const fd = new FormData();
  fd.append('file', new Blob(['x']), 't.xlsx');
  const res = await fetch(`${baseUrl}/api/v1/market/admin/excel`, { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: fd });
  assert.equal(res.status, 403);
});
