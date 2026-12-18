import { test, describe, before, after, beforeEach, afterEach } from 'node:test';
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
    user = await prisma.user.create({
      data: { email: `admin-${Date.now()}@example.com`, password: 'x', name: 'Admin', role: 'SUPER_ADMIN' },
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

test('POST /seller/apply creates store with status=PENDING', async () => {
  await cleanup();
  const user = await prisma.user.create({
    data: { email: `seller-${Date.now()}@example.com`, password: 'x', name: 'Seller', role: 'USER' },
  });
  const token = signAccessToken({ sub: user.id, role: user.role });

  const res = await fetch(`${baseUrl}/api/v1/market/store-applications`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({
      name: 'Test Store',
      managerName: 'Manager',
      phone: '09123456789',
      province: 'Tehran',
      city: 'Tehran',
      address: 'Some address here',
    }),
  });
  assert.equal(res.status, 201);
  const json = await res.json();
  const store = await prisma.marketStore.findFirst({ where: { ownerUserId: user.id } });
  assert.ok(store, 'store should exist');
  assert.equal(store.status, 'PENDING');
  assert.ok(store.submittedAt, 'submittedAt should not be null');
});

test('POST /admin/sellers/:id/approve transitions PENDING -> APPROVED', async () => {
  await cleanup();
  const admin = await getAdminUser();
  const owner = await prisma.user.create({
    data: { email: `owner-${Date.now()}@example.com`, password: 'x', name: 'Owner', role: 'USER' },
  });
  const store = await prisma.marketStore.create({
    data: { code: `S${Date.now()}`, name: 'Pending Store', slug: `pending-${Date.now()}`, status: 'PENDING', ownerUserId: owner.id },
  });

  const token = signAccessToken({ sub: admin.id, role: admin.role, tokenVersion: admin.tokenVersion });
  const res = await fetch(`${baseUrl}/api/v1/market/admin/sellers/${store.id}/approve`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}` },
  });
  assert.equal(res.status, 200);

  const updated = await prisma.marketStore.findUnique({ where: { id: store.id } });
  assert.equal(updated.status, 'APPROVED');
  assert.ok(updated.approvedAt, 'approvedAt should be set');
  assert.equal(updated.approvedBy, admin.id);

  const audit = await prisma.marketAuditLog.findFirst({ where: { entityId: store.id, action: 'APPROVE' } });
  assert.ok(audit, 'audit log row should exist');
});

test('POST /admin/sellers/:id/reject requires reason >= 10 chars', async () => {
  await cleanup();
  const admin = await getAdminUser();
  const owner = await prisma.user.create({
    data: { email: `owner2-${Date.now()}@example.com`, password: 'x', name: 'Owner2', role: 'USER' },
  });
  const store = await prisma.marketStore.create({
    data: { code: `S${Date.now()}`, name: 'Pending Store2', slug: `pending2-${Date.now()}`, status: 'PENDING', ownerUserId: owner.id },
  });

  const token = signAccessToken({ sub: admin.id, role: admin.role, tokenVersion: admin.tokenVersion });

  const shortRes = await fetch(`${baseUrl}/api/v1/market/admin/sellers/${store.id}/reject`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({ reason: 'short' }),
  });
  assert.equal(shortRes.status, 400);

  const okRes = await fetch(`${baseUrl}/api/v1/market/admin/sellers/${store.id}/reject`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({ reason: 'This is a valid rejection reason' }),
  });
  assert.equal(okRes.status, 200);

  const updated = await prisma.marketStore.findUnique({ where: { id: store.id } });
  assert.equal(updated.status, 'REJECTED');
  assert.equal(updated.rejectionReason, 'This is a valid rejection reason');

  const audit = await prisma.marketAuditLog.findFirst({ where: { entityId: store.id, action: 'REJECT' } });
  assert.ok(audit, 'audit log row should exist');
});

test('Approved store appears in GET /market/stores', async () => {
  await cleanup();
  const owner = await prisma.user.create({
    data: { email: `owner3-${Date.now()}@example.com`, password: 'x', name: 'Owner3', role: 'USER' },
  });
  const store = await prisma.marketStore.create({
    data: { code: `S${Date.now()}`, name: 'Approved Store Visible', slug: `approved-${Date.now()}`, status: 'APPROVED', ownerUserId: owner.id },
  });

  const res = await fetch(`${baseUrl}/api/v1/market/stores`);
  assert.equal(res.status, 200);
  const json = await res.json();
  const items = json.data || json.items || json;
  const arr = Array.isArray(items) ? items : (items.items || []);
  const found = arr.some((s) => s.name === 'Approved Store Visible' || s.id === store.id);
  assert.ok(found, 'approved store should appear');
});

test('Rejected store does NOT appear in GET /market/stores', async () => {
  await cleanup();
  const owner = await prisma.user.create({
    data: { email: `owner4-${Date.now()}@example.com`, password: 'x', name: 'Owner4', role: 'USER' },
  });
  await prisma.marketStore.create({
    data: { code: `S${Date.now()}`, name: 'Rejected Store Hidden', slug: `rejected-${Date.now()}`, status: 'REJECTED', ownerUserId: owner.id },
  });

  const res = await fetch(`${baseUrl}/api/v1/market/stores`);
  assert.equal(res.status, 200);
  const json = await res.json();
  const items = json.data || json.items || json;
  const arr = Array.isArray(items) ? items : (items.items || []);
  const found = arr.some((s) => s.name === 'Rejected Store Hidden');
  assert.equal(found, false, 'rejected store should not appear');
});

test('Non-admin receives 403 on approval endpoints', async () => {
  await cleanup();
  const user = await prisma.user.create({
    data: { email: `user-${Date.now()}@example.com`, password: 'x', name: 'User', role: 'USER' },
  });
  const token = signAccessToken({ sub: user.id, role: user.role });

  const owner = await prisma.user.create({
    data: { email: `owner5-${Date.now()}@example.com`, password: 'x', name: 'Owner5', role: 'USER' },
  });
  const store = await prisma.marketStore.create({
    data: { code: `S${Date.now()}`, name: 'Store', slug: `store-${Date.now()}`, status: 'PENDING', ownerUserId: owner.id },
  });

  const endpoints = [
    { method: 'GET', path: `/api/v1/market/admin/sellers` },
    { method: 'GET', path: `/api/v1/market/admin/sellers/${store.id}` },
    { method: 'POST', path: `/api/v1/market/admin/sellers/${store.id}/approve` },
    { method: 'POST', path: `/api/v1/market/admin/sellers/${store.id}/reject`, body: { reason: 'This is a valid rejection reason' } },
    { method: 'POST', path: `/api/v1/market/admin/sellers/${store.id}/request-correction`, body: { note: 'This is a valid correction note' } },
  ];

  for (const ep of endpoints) {
    const res = await fetch(`${baseUrl}${ep.path}`, {
      method: ep.method,
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: ep.body ? JSON.stringify(ep.body) : undefined,
    });
    assert.equal(res.status, 403, `${ep.method} ${ep.path} should be 403`);
  }

  const unauth = await fetch(`${baseUrl}/api/v1/market/admin/sellers`);
  assert.equal(unauth.status, 401);
});
