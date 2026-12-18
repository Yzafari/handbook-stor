import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import prisma from '../src/config/database.js';
import { signAccessToken } from '../src/utils/jwt.util.js';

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

async function cleanup() {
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

async function createSellerWithProduct() {
  const user = await prisma.user.create({
    data: { email: `seller-${Date.now()}-${Math.random()}@example.com`, password: 'x', name: 'Seller', role: 'USER' },
  });
  const store = await prisma.marketStore.create({
    data: { code: `S${Date.now()}${Math.random()}`, name: 'Store', slug: `store-${Date.now()}-${Math.random()}`, status: 'APPROVED', ownerUserId: user.id },
  });
  const category = await prisma.marketCategory.create({ data: { name: 'Cat', slug: `cat-${Date.now()}-${Math.random()}` } });
  const product = await prisma.marketProduct.create({
    data: { code: `P${Date.now()}${Math.random()}`, name: 'Product', categoryId: category.id, isActive: true, ownerStoreId: store.id },
  });
  return { user, store, product };
}

test('POST /seller/products/:id/image saves file and updates imageUrl', async () => {
  await cleanup();
  const { user, product } = await createSellerWithProduct();
  const token = signAccessToken({ sub: user.id, role: user.role });

  const png = Buffer.from(
    '89504e470d0a1a0a0000000d4948445200000001000000010806000000' +
    '1f15c4890000000a49444154789c6360000002000154a24f5d0000000049454e44ae426082',
    'hex'
  );

  const form = new FormData();
  form.append('image', new Blob([png], { type: 'image/png' }), 'test.png');

  const res = await fetch(`${baseUrl}/api/v1/market/seller/products/${product.id}/image`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}` },
    body: form,
  });
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.match(json.imageUrl, /^\/uploads\/products\/.*\.png$/);

  const updated = await prisma.marketProduct.findUnique({ where: { id: product.id } });
  assert.equal(updated.imageUrl, json.imageUrl);

  const diskPath = path.join(process.cwd(), 'storage', json.imageUrl.slice(1));
  assert.ok(fs.existsSync(diskPath), 'file should exist on disk');
  if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
});

test('rejects files larger than 2MB with 413', async () => {
  await cleanup();
  const { user, product } = await createSellerWithProduct();
  const token = signAccessToken({ sub: user.id, role: user.role });

  const big = Buffer.alloc(2.5 * 1024 * 1024, 0xff);
  const form = new FormData();
  form.append('image', new Blob([big], { type: 'image/png' }), 'big.png');

  const res = await fetch(`${baseUrl}/api/v1/market/seller/products/${product.id}/image`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}` },
    body: form,
  });
  assert.equal(res.status, 413);
});

test('rejects non-image mime types with 415', async () => {
  await cleanup();
  const { user, product } = await createSellerWithProduct();
  const token = signAccessToken({ sub: user.id, role: user.role });

  const buf = Buffer.from('hello');
  const form = new FormData();
  form.append('image', new Blob([buf], { type: 'text/plain' }), 'file.txt');

  const res = await fetch(`${baseUrl}/api/v1/market/seller/products/${product.id}/image`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}` },
    body: form,
  });
  assert.equal(res.status, 415);
});

test('seller cannot upload to another seller product (403)', async () => {
  await cleanup();
  const a = await createSellerWithProduct();
  const b = await createSellerWithProduct();
  const tokenB = signAccessToken({ sub: b.user.id, role: b.user.role });

  const png = Buffer.from('89504e47', 'hex');
  const form = new FormData();
  form.append('image', new Blob([png], { type: 'image/png' }), 'x.png');

  const res = await fetch(`${baseUrl}/api/v1/market/seller/products/${a.product.id}/image`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${tokenB}` },
    body: form,
  });
  assert.equal(res.status, 403);
});
