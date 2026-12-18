import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mock } from 'node:test';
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

async function getAdminUser() {
  let user = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' }, select: { id: true, role: true, tokenVersion: true } });
  if (!user) user = await prisma.user.findFirst({ where: { role: 'ADMIN' }, select: { id: true, role: true, tokenVersion: true } });
  if (!user) {
    user = await prisma.user.create({ data: { email: `admin-${Date.now()}@example.com`, password: 'x', name: 'Admin', role: 'SUPER_ADMIN' } });
  }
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

async function setupBase() {
  const admin = await getAdminUser();
  const store = await prisma.marketStore.create({
    data: { code: `S${Date.now()}`, name: 'Store', slug: `store-${Date.now()}`, status: 'APPROVED', ownerUserId: admin.id },
  });
  const category = await prisma.marketCategory.create({
    data: { name: 'Cat', slug: `cat-${Date.now()}` },
  });
  return { admin, store, category };
}

test('POST /admin/products/:id/featured toggles isFeatured', async () => {
  const { admin, store, category } = await setupBase();
  const product = await prisma.marketProduct.create({
    data: { code: `P${Date.now()}`, name: 'Prod', isActive: true, isFeatured: false, images: ['img.jpg'], ownerStoreId: store.id, categoryId: category.id },
  });
  const token = signAccessToken({ sub: admin.id, role: admin.role, tokenVersion: admin.tokenVersion });
  const res = await fetch(`${baseUrl}/api/v1/market/admin/products/${product.id}/featured`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({ isFeatured: true }),
  });
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.data.isFeatured, true);
  const updated = await prisma.marketProduct.findUnique({ where: { id: product.id } });
  assert.equal(updated.isFeatured, true);
});

test('Non-admin cannot toggle featured flag (403)', async () => {
  const { store, category } = await setupBase();
  const user = await prisma.user.create({ data: { email: `u-${Date.now()}@example.com`, password: 'x', name: 'User', role: 'USER' } });
  const product = await prisma.marketProduct.create({
    data: { code: `P${Date.now()}`, name: 'Prod', isActive: true, isFeatured: false, images: ['img.jpg'], ownerStoreId: store.id, categoryId: category.id },
  });
  const token = signAccessToken({ sub: user.id, role: user.role, tokenVersion: user.tokenVersion ?? 0 });
  const res = await fetch(`${baseUrl}/api/v1/market/admin/products/${product.id}/featured`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({ isFeatured: true }),
  });
  assert.equal(res.status, 403);
});

test('GET /market/featured returns only featured products', async () => {
  const { store, category } = await setupBase();
  const a = await prisma.marketProduct.create({ data: { code: `A${Date.now()}`, name: 'A', isActive: true, isFeatured: true, images: ['img.jpg'], ownerStoreId: store.id, categoryId: category.id } });
  const b = await prisma.marketProduct.create({ data: { code: `B${Date.now()}`, name: 'B', isActive: true, isFeatured: true, images: ['img.jpg'], ownerStoreId: store.id, categoryId: category.id } });
  await prisma.marketProduct.create({ data: { code: `C${Date.now()}`, name: 'C', isActive: true, isFeatured: false, images: ['img.jpg'], ownerStoreId: store.id, categoryId: category.id } });

  const res = await fetch(`${baseUrl}/api/v1/market/featured`);
  assert.equal(res.status, 200);
  const json = await res.json();
  const items = json.data || json.items || [];
  assert.equal(items.length, 2);
  const ids = items.map((p) => p.id);
  assert.ok(ids.includes(a.id));
  assert.ok(ids.includes(b.id));
});

test('GET /market/products?isFeatured=true filters correctly', async () => {
  const { store, category } = await setupBase();
  const a = await prisma.marketProduct.create({ data: { code: `A${Date.now()}`, name: 'A', isActive: true, isFeatured: true, images: ['img.jpg'], ownerStoreId: store.id, categoryId: category.id } });
  const b = await prisma.marketProduct.create({ data: { code: `B${Date.now()}`, name: 'B', isActive: true, isFeatured: true, images: ['img.jpg'], ownerStoreId: store.id, categoryId: category.id } });
  await prisma.marketProduct.create({ data: { code: `C${Date.now()}`, name: 'C', isActive: true, isFeatured: false, images: ['img.jpg'], ownerStoreId: store.id, categoryId: category.id } });
  await prisma.marketListing.createMany({ data: [
    { productId: a.id, storeId: store.id, price: 10, status: 'ACTIVE' },
    { productId: b.id, storeId: store.id, price: 20, status: 'ACTIVE' },
  ] });

  const res = await fetch(`${baseUrl}/api/v1/market/products?isFeatured=true`);
  assert.equal(res.status, 200);
  const json = await res.json();
  const items = json.data || json.items || [];
  // response shape: ok(data=items, meta=pagination) so json.data is items
  assert.equal(items.length, 2);
});

test('Default search puts promoted products first', async () => {
  const { store, category } = await setupBase();
  const a = await prisma.marketProduct.create({ data: { code: `A${Date.now()}`, name: 'A', isActive: true, isPromoted: true, images: ['img.jpg'], ownerStoreId: store.id, categoryId: category.id, createdAt: new Date('2020-01-01') } });
  const b = await prisma.marketProduct.create({ data: { code: `B${Date.now()}`, name: 'B', isActive: true, isPromoted: false, images: ['img.jpg'], ownerStoreId: store.id, categoryId: category.id, createdAt: new Date('2021-01-01') } });
  const c = await prisma.marketProduct.create({ data: { code: `C${Date.now()}`, name: 'C', isActive: true, isPromoted: false, images: ['img.jpg'], ownerStoreId: store.id, categoryId: category.id, createdAt: new Date('2022-01-01') } });
  await prisma.marketListing.createMany({ data: [
    { productId: a.id, storeId: store.id, price: 10, status: 'ACTIVE' },
    { productId: b.id, storeId: store.id, price: 20, status: 'ACTIVE' },
    { productId: c.id, storeId: store.id, price: 30, status: 'ACTIVE' },
  ] });

  const res = await fetch(`${baseUrl}/api/v1/market/products`);
  assert.equal(res.status, 200);
  const json = await res.json();
  const items = json.data || json.items || [];
  assert.ok(items.length >= 3);
  assert.equal(items[0].id, a.id);
});

test('Explicit sortBy overrides promoted priority', async () => {
  const { store, category } = await setupBase();
  const a = await prisma.marketProduct.create({ data: { code: `A${Date.now()}`, name: 'A', isActive: true, isPromoted: true, images: ['img.jpg'], ownerStoreId: store.id, categoryId: category.id } });
  const b = await prisma.marketProduct.create({ data: { code: `B${Date.now()}`, name: 'B', isActive: true, isPromoted: false, images: ['img.jpg'], ownerStoreId: store.id, categoryId: category.id } });
  const c = await prisma.marketProduct.create({ data: { code: `C${Date.now()}`, name: 'C', isActive: true, isPromoted: false, images: ['img.jpg'], ownerStoreId: store.id, categoryId: category.id } });
  await prisma.marketListing.createMany({ data: [
    { productId: a.id, storeId: store.id, price: 100, status: 'ACTIVE' },
    { productId: b.id, storeId: store.id, price: 50, status: 'ACTIVE' },
    { productId: c.id, storeId: store.id, price: 200, status: 'ACTIVE' },
  ] });

  const res = await fetch(`${baseUrl}/api/v1/market/products?sortBy=cheapest`);
  assert.equal(res.status, 200);
  const json = await res.json();
  const items = json.data || json.items || [];
  assert.equal(items[0].id, b.id);
});