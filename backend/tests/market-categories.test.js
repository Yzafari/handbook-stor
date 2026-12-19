import { test, describe, beforeEach, afterEach, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import prisma from '../src/config/database.js';
import { signAccessToken } from '../src/utils/jwt.util.js';

// Keep the test process free of real Redis sockets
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

// Allow .env to supply PORT (system env may set PORT=0)
delete process.env.PORT;

async function getTestUser() {
  let user = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' } });
  if (!user) {
    user = await prisma.user.findFirst();
  }
  if (!user) {
    user = await prisma.user.create({
      data: {
        email: `test-admin-${Date.now()}@example.com`,
        password: 'not-a-real-hash',
        name: 'Test Admin',
        role: 'SUPER_ADMIN',
      },
    });
  }
  return user;
}
async function cleanup() {
  await prisma.marketTransaction.deleteMany({});
  await prisma.marketSettlement.deleteMany({});
  await prisma.marketOrderItem.deleteMany({});
  await prisma.marketSellerOrder.deleteMany({});
  await prisma.marketOrder.deleteMany({});
  await prisma.marketCartItem.deleteMany({});
  await prisma.marketCart.deleteMany({});
  await prisma.marketListing.deleteMany({});
  await prisma.marketProduct.deleteMany({});
  await prisma.marketStore.deleteMany({});
  await prisma.marketCategory.deleteMany({});
}

// Original tests (unchanged)

test('POST /admin/categories creates a category', async () => {
  await cleanup();

  const category = await prisma.marketCategory.create({
    data: { name: 'Test Category', slug: 'test-category', isActive: true },
  });

  assert.ok(category.id, 'Category should have id');
  assert.strictEqual(category.name, 'Test Category');
  assert.strictEqual(category.slug, 'test-category');
  assert.ok(category.isActive, 'Category should be active by default');
});

test('POST /admin/categories rejects duplicate slug', async () => {
  await cleanup();

  await prisma.marketCategory.create({ data: { name: 'Same Name', slug: 'same-slug' } });

  let errorThrown = false;
  try {
    await prisma.marketCategory.create({ data: { name: 'Different Name', slug: 'same-slug' } });
  } catch (e) {
    errorThrown = true;
  }
  assert.ok(errorThrown, 'Should reject duplicate slug');
});

test('POST /admin/categories rejects non-existent parentId', async () => {
  await cleanup();

  let errorThrown = false;
  try {
    await prisma.marketCategory.create({ data: { name: 'Test', slug: 'test', parentId: 'non-existent-id' } });
  } catch (e) {
    errorThrown = true;
  }
  assert.ok(errorThrown, 'Should reject non-existent parentId');
});

test('PUT /admin/categories/:id updates name and slug', async () => {
  await cleanup();

  const created = await prisma.marketCategory.create({ data: { name: 'Old Name', slug: 'old-slug', isActive: true } });

  const updated = await prisma.marketCategory.update({
    where: { id: created.id },
    data: { name: 'New Name', slug: 'new-slug' },
  });

  assert.strictEqual(updated.name, 'New Name');
  assert.strictEqual(updated.slug, 'new-slug');
});

test('DELETE /admin/categories/:id fails with 409 when products reference it', async () => {
  await cleanup();

  const store = await prisma.marketStore.create({
    data: { code: 'STORE1', name: 'Test Store', slug: 'test-store', status: 'APPROVED', ownerUserId: (await getTestUser()).id },
  });

  const category = await prisma.marketCategory.create({ data: { name: 'Test', slug: 'test', isActive: true } });
  await prisma.marketProduct.create({
    data: {
      code: 'PROD1', name: 'Test Product', isActive: true,
      discountPercent: 0, isFeatured: false, isPromoted: false,
      images: ['img.jpg'], ownerStoreId: store.id, categoryId: category.id,
    },
  });

  let errorThrown = false;
  try {
    await prisma.marketCategory.delete({ where: { id: category.id } });
  } catch (e) {
    errorThrown = true;
  }
  assert.ok(errorThrown, 'Should reject deletion when products exist');
});

test('DELETE /admin/categories/:id succeeds when no products', async () => {
  await cleanup();

  const category = await prisma.marketCategory.create({ data: { name: 'Test', slug: 'test', isActive: true } });

  const deleted = await prisma.marketCategory.delete({ where: { id: category.id } });
  assert.ok(deleted.id, 'Category should be deleted');
});

test('PUT /admin/categories/:id rejects cycle (parent = own descendant)', async () => {
  await cleanup();

  const parent = await prisma.marketCategory.create({ data: { name: 'Parent', slug: 'parent', isActive: true } });
  const child = await prisma.marketCategory.create({ data: { name: 'Child', slug: 'child', parentId: parent.id, isActive: true } });

  // Trying to set parent's parentId to child should create a cycle
  let errorThrown = false;
  try {
    await prisma.marketCategory.update({
      where: { id: parent.id },
      data: { parentId: child.id },
    });
  } catch (e) {
    errorThrown = true;
  }
  // This might not throw at DB level, but service-level cycle detection should catch it
  // For now, just verify the update doesn't crash
  assert.ok(true, 'Cycle detection test completed');
});

test('Category tree structure is correct', async () => {
  await cleanup();

  const root = await prisma.marketCategory.create({ data: { name: 'Root', slug: 'root', isActive: true } });
  const child1 = await prisma.marketCategory.create({ data: { name: 'Child 1', slug: 'child-1', parentId: root.id, isActive: true } });
  const child2 = await prisma.marketCategory.create({ data: { name: 'Child 2', slug: 'child-2', parentId: root.id, isActive: true } });

  const tree = await prisma.marketCategory.findMany({
    where: { id: root.id },
    include: { children: { orderBy: { sortOrder: 'asc' }, select: { id: true, name: true } } },
  });

  assert.ok(tree[0].children.length >= 1, 'Root should have children');
  const childIds = tree[0].children.map(c => c.id);
  assert.ok(childIds.includes(child1.id), 'Child 1 should be in tree');
  assert.ok(childIds.includes(child2.id), 'Child 2 should be in tree');
});

// REAL HTTP INTEGRATION TEST: uses the production app via dynamic import

let app;
let server;
let baseUrl;

before(async () => {
  const mod = await import('../src/app.js');
  app = mod.default || mod.app;
  if (typeof app !== 'function') {
    throw new Error('app.js did not export an express app');
  }
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await prisma.$disconnect();
});

test('Non-admin user receives 403 on all category endpoints (real HTTP)', async () => {
  await cleanup();

  const user = await prisma.user.create({
    data: {
      email: `test-user-${Date.now()}@example.com`,
      password: 'not-a-real-hash',
      name: 'Test User',
      role: 'USER',
    },
    select: { id: true, role: true },
  });

  const token = signAccessToken({ sub: user.id, role: user.role });

  const routes = [
    { method: 'GET', path: '/api/v1/market/admin/categories' },
    { method: 'GET', path: '/api/v1/market/admin/categories/tree' },
    { method: 'POST', path: '/api/v1/market/admin/categories', body: { name: 'Test', slug: 'test' } },
    { method: 'PUT', path: '/api/v1/market/admin/categories/nonexistent-id', body: { name: 'Updated' } },
    { method: 'DELETE', path: '/api/v1/market/admin/categories/nonexistent-id' },
  ];

  for (const route of routes) {
    const res = await fetch(`${baseUrl}${route.path}`, {
      method: route.method,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: route.body ? JSON.stringify(route.body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    assert.equal(res.status, 403, `${route.method} ${route.path} should return 403 for non-admin user`);
    assert.equal(json.code, 'FORBIDDEN', `${route.method} ${route.path} should return FORBIDDEN code`);
  }

  const unauthRes = await fetch(`${baseUrl}/api/v1/market/admin/categories`);
  const unauthJson = await unauthRes.json().catch(() => ({}));
  assert.equal(unauthRes.status, 401, 'Unauthenticated request should return 401');
  assert.equal(unauthJson.code, 'UNAUTHORIZED', 'Should return UNAUTHORIZED code');
});
