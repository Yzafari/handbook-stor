import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import prisma from '../src/config/database.js';
import { signAccessToken } from '../src/utils/jwt.util.js';
import XLSX from 'xlsx';

const redisStub = {
  isOpen: false,
  isReady: false,
  connect: async () => {},
  get: async () => null,
  set: async () => 'OK',
  del: async () => 0,
  eval: async () => null,
  incrBy: async () => 0,
  expire: async () => true,
  quit: async () => {},
};

mock.module('../src/services/cache/redis-cache.js', {
  namedExports: {
    getCachedJson: async () => null,
    setCachedJson: async () => false,
    deleteCachedJson: async () => {},
    closeRedisCache: async () => {},
    incrementRateLimitCounter: async () => null,
    decrementRateLimitCounter: async () => false,
    resetRateLimitCounter: async () => false,
  },
});

mock.module('../src/config/redis.js', {
  defaultExport: redisStub,
  namedExports: { redis: redisStub },
});

delete process.env.PORT;

async function getAdminUser() {
  let user = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' }, select: { id: true, role: true, tokenVersion: true } });
  if (!user) user = await prisma.user.findFirst({ where: { role: 'ADMIN' }, select: { id: true, role: true, tokenVersion: true } });
  if (!user) user = await prisma.user.create({ data: { email: `admin-${Date.now()}@example.com`, password: 'x', name: 'Admin', role: 'SUPER_ADMIN' } });
  return user;
}

async function cleanup() {
  await prisma.marketTransaction.deleteMany({});
  await prisma.marketSettlement.deleteMany({});
  await prisma.marketCartItem.deleteMany({});
  await prisma.marketCart.deleteMany({});
  await prisma.marketListing.deleteMany({});
  await prisma.marketProduct.deleteMany({});
  await prisma.marketStore.deleteMany({});
  await prisma.marketCategory.deleteMany({});
}

let app;
let server;
let baseUrl;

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
  await cleanup();
});

async function exportWorkbook(token) {
  const res = await fetch(`${baseUrl}/api/v1/market/admin/stores/export`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /spreadsheetml/);
  const buffer = Buffer.from(await res.arrayBuffer());
  return XLSX.read(buffer, { type: 'buffer' });
}

test('Export creates one sheet per APPROVED store', async () => {
  const admin = await getAdminUser();
  const token = signAccessToken({ sub: admin.id, role: admin.role, tokenVersion: admin.tokenVersion });
  const cat = await prisma.marketCategory.create({ data: { name: 'Cat', slug: `cat-${Date.now()}` } });
  const storeA = await prisma.marketStore.create({ data: { code: `SA${Date.now()}`, name: 'Store A', slug: `sa-${Date.now()}`, status: 'APPROVED', ownerUserId: admin.id } });
  const storeB = await prisma.marketStore.create({ data: { code: `SB${Date.now()}`, name: 'Store B', slug: `sb-${Date.now()}`, status: 'APPROVED', ownerUserId: admin.id } });
  await prisma.marketStore.create({ data: { code: `SC${Date.now()}`, name: 'Store C', slug: `sc-${Date.now()}`, status: 'REJECTED', ownerUserId: admin.id } });
  const pa = await prisma.marketProduct.create({ data: { code: `PA${Date.now()}`, name: 'Prod A', isActive: true, images: ['img.jpg'], ownerStoreId: storeA.id, categoryId: cat.id } });
  const pb = await prisma.marketProduct.create({ data: { code: `PB${Date.now()}`, name: 'Prod B', isActive: true, images: ['img.jpg'], ownerStoreId: storeB.id, categoryId: cat.id } });
  await prisma.marketListing.create({ data: { productId: pa.id, storeId: storeA.id, price: 10, status: 'ACTIVE', inventoryQuantity: 5 } });
  await prisma.marketListing.create({ data: { productId: pb.id, storeId: storeB.id, price: 20, status: 'ACTIVE', inventoryQuantity: 7 } });

  const wb = await exportWorkbook(token);
  assert.equal(wb.SheetNames.length, 2);
  const names = wb.SheetNames;
  // each sheet has its product
  let foundA = false; let foundB = false;
  for (const sheetName of names) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1 });
    for (const row of rows) {
      if (Array.isArray(row) && row.includes('Prod A')) foundA = true;
      if (Array.isArray(row) && row.includes('Prod B')) foundB = true;
    }
  }
  assert.ok(foundA, 'Prod A should be in export');
  assert.ok(foundB, 'Prod B should be in export');
});

test('Adding new approved store adds a sheet on next export', async () => {
  const admin = await getAdminUser();
  const token = signAccessToken({ sub: admin.id, role: admin.role, tokenVersion: admin.tokenVersion });
  const cat = await prisma.marketCategory.create({ data: { name: 'Cat', slug: `cat-${Date.now()}` } });
  const storeA = await prisma.marketStore.create({ data: { code: `SA${Date.now()}`, name: 'Store A', slug: `sa-${Date.now()}`, status: 'APPROVED', ownerUserId: admin.id } });
  const pa = await prisma.marketProduct.create({ data: { code: `PA${Date.now()}`, name: 'Prod A', isActive: true, images: ['img.jpg'], ownerStoreId: storeA.id, categoryId: cat.id } });
  await prisma.marketListing.create({ data: { productId: pa.id, storeId: storeA.id, price: 10, status: 'ACTIVE', inventoryQuantity: 5 } });

  const wb1 = await exportWorkbook(token);
  const firstNames = [...wb1.SheetNames];

  const storeD = await prisma.marketStore.create({ data: { code: `SD${Date.now()}`, name: 'Store D', slug: `sd-${Date.now()}`, status: 'APPROVED', ownerUserId: admin.id } });
  const pd = await prisma.marketProduct.create({ data: { code: `PD${Date.now()}`, name: 'Prod D', isActive: true, images: ['img.jpg'], ownerStoreId: storeD.id, categoryId: cat.id } });
  await prisma.marketListing.create({ data: { productId: pd.id, storeId: storeD.id, price: 30, status: 'ACTIVE', inventoryQuantity: 9 } });

  const wb2 = await exportWorkbook(token);
  assert.equal(wb2.SheetNames.length, firstNames.length + 1);
  assert.ok(wb2.SheetNames.some((n) => n.includes(storeD.code.slice(0, 10))), 'New store sheet should exist');
  // old sheets intact
  for (const name of firstNames) {
    assert.ok(wb2.SheetNames.includes(name), `Original sheet ${name} should remain`);
  }
});

test('Sheet names are <=31 chars (Excel limit)', async () => {
  const admin = await getAdminUser();
  const token = signAccessToken({ sub: admin.id, role: admin.role, tokenVersion: admin.tokenVersion });
  const cat = await prisma.marketCategory.create({ data: { name: 'Cat', slug: `cat-${Date.now()}` } });
  const longCode = 'A'.repeat(50);
  const store = await prisma.marketStore.create({ data: { code: longCode, name: 'Long Store', slug: `long-${Date.now()}`, status: 'APPROVED', ownerUserId: admin.id } });
  const p = await prisma.marketProduct.create({ data: { code: `P${Date.now()}`, name: 'Prod', isActive: true, images: ['img.jpg'], ownerStoreId: store.id, categoryId: cat.id } });
  await prisma.marketListing.create({ data: { productId: p.id, storeId: store.id, price: 10, status: 'ACTIVE', inventoryQuantity: 1 } });

  const wb = await exportWorkbook(token);
  for (const name of wb.SheetNames) {
    assert.ok(name.length <= 31, `Sheet name ${name} exceeds 31 chars`);
  }
});

test('Each sheet contains required columns and correct rows', async () => {
  const admin = await getAdminUser();
  const token = signAccessToken({ sub: admin.id, role: admin.role, tokenVersion: admin.tokenVersion });
  const cat = await prisma.marketCategory.create({ data: { name: 'Cat', slug: `cat-${Date.now()}` } });
  const store = await prisma.marketStore.create({ data: { code: `SS${Date.now()}`, name: 'Store Single', slug: `ss-${Date.now()}`, status: 'APPROVED', ownerUserId: admin.id } });
  const p1 = await prisma.marketProduct.create({ data: { code: `P1${Date.now()}`, name: 'Product One', brand: 'BrandX', isActive: true, discountPercent: 10, images: ['img.jpg'], ownerStoreId: store.id, categoryId: cat.id } });
  const p2 = await prisma.marketProduct.create({ data: { code: `P2${Date.now()}`, name: 'Product Two', brand: 'BrandY', isActive: true, discountPercent: 0, images: ['img.jpg'], ownerStoreId: store.id, categoryId: cat.id } });
  await prisma.marketListing.create({ data: { productId: p1.id, storeId: store.id, price: 100, status: 'ACTIVE', inventoryQuantity: 4 } });
  await prisma.marketListing.create({ data: { productId: p2.id, storeId: store.id, price: 200, status: 'ACTIVE', inventoryQuantity: 6 } });

  const wb = await exportWorkbook(token);
  assert.equal(wb.SheetNames.length, 1);
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });
  // row index 1 (second row) should be headers
  const headerRow = rows[1];
  for (const col of ['name', 'brand', 'price', 'stock', 'discountPercent']) {
    assert.ok(headerRow.includes(col), `Header should include ${col}`);
  }
  // data rows start at index 2
  const dataRows = rows.slice(2).filter((r) => Array.isArray(r) && r.length > 0);
  assert.equal(dataRows.length, 2);
});