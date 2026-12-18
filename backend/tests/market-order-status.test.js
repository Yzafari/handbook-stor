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
    user = await prisma.user.create({
      data: { email: `admin-${Date.now()}@example.com`, password: 'x', name: 'Admin', role: 'SUPER_ADMIN' },
    });
  }
  return user;
}

async function cleanup() {
  await prisma.marketOrderStatusLog.deleteMany({});
  await prisma.marketTransaction.deleteMany({});
  await prisma.marketSettlement.deleteMany({});
  await prisma.marketOrderItem.deleteMany({});
  await prisma.marketSellerOrder.deleteMany({});
  await prisma.marketOrder.deleteMany({});
  await prisma.marketListing.deleteMany({});
  await prisma.marketProduct.deleteMany({});
  await prisma.marketStore.deleteMany({});
  await prisma.marketCategory.deleteMany({});
}

async function createOrder(userId, status = 'AWAITING_SUPPORT', extra = {}) {
  return prisma.marketOrder.create({
    data: {
      orderNumber: `GH-${Date.now()}-${Math.random()}`,
      buyerId: userId,
      buyerPhone: '09123456789',
      shipProvince: 'Tehran',
      shipCity: 'Tehran',
      shipAddress: 'Some address here',
      currency: 'IRR',
      itemsSubtotal: 100,
      taxTotal: 0,
      grandTotal: 100,
      termsVersion: '1',
      termsAcceptedAt: new Date(),
      status,
      ...extra,
    },
  });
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

test('Valid transition AWAITING_SUPPORT -> PAID succeeds and logs status', async () => {
  const admin = await getAdminUser();
  const user = await prisma.user.create({ data: { email: `u-${Date.now()}@example.com`, password: 'x', name: 'User', role: 'USER' } });
  const order = await createOrder(user.id, 'AWAITING_SUPPORT');

  const token = signAccessToken({ sub: admin.id, role: admin.role, tokenVersion: admin.tokenVersion });
  const res = await fetch(`${baseUrl}/api/v1/market/admin/orders/${order.id}/status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({ status: 'PAID', note: 'paid' }),
  });
  assert.equal(res.status, 200);

  const updated = await prisma.marketOrder.findUnique({ where: { id: order.id } });
  assert.equal(updated.status, 'PAID');
  assert.ok(updated.statusChangedAt, 'statusChangedAt should be set');
  assert.equal(updated.statusChangedBy, admin.id);

  const logs = await prisma.marketOrderStatusLog.findMany({ where: { orderId: order.id } });
  assert.equal(logs.length, 1);
  assert.equal(logs[0].fromStatus, 'AWAITING_SUPPORT');
  assert.equal(logs[0].toStatus, 'PAID');
});

test('Invalid transition AWAITING_SUPPORT -> SHIPPED returns 409', async () => {
  const admin = await getAdminUser();
  const user = await prisma.user.create({ data: { email: `u2-${Date.now()}@example.com`, password: 'x', name: 'User2', role: 'USER' } });
  const order = await createOrder(user.id, 'AWAITING_SUPPORT');

  const token = signAccessToken({ sub: admin.id, role: admin.role, tokenVersion: admin.tokenVersion });
  const res = await fetch(`${baseUrl}/api/v1/market/admin/orders/${order.id}/status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({ status: 'SHIPPED' }),
  });
  assert.equal(res.status, 409);
  const json = await res.json();
  assert.equal(json.code, 'INVALID_TRANSITION');
  assert.deepEqual(json.allowed, ['PAID', 'CANCELLED']);
});

test('Terminal state COMPLETED rejects any transition', async () => {
  const admin = await getAdminUser();
  const user = await prisma.user.create({ data: { email: `u3-${Date.now()}@example.com`, password: 'x', name: 'User3', role: 'USER' } });
  const order = await createOrder(user.id, 'COMPLETED');

  const token = signAccessToken({ sub: admin.id, role: admin.role, tokenVersion: admin.tokenVersion });
  for (const status of ['PAID', 'SHIPPED', 'CANCELLED']) {
    const res = await fetch(`${baseUrl}/api/v1/market/admin/orders/${order.id}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ status }),
    });
    assert.equal(res.status, 409, `${status} should be rejected`);
  }
});

test('Refund transition restores stock and creates refund transaction', async () => {
  const admin = await getAdminUser();
  const user = await prisma.user.create({ data: { email: `u4-${Date.now()}@example.com`, password: 'x', name: 'User4', role: 'USER' } });

  const store = await prisma.marketStore.create({
    data: { code: `S${Date.now()}`, name: 'Store', slug: `store-${Date.now()}`, status: 'APPROVED', ownerUserId: user.id, commissionRate: 5 },
  });
  const category = await prisma.marketCategory.create({ data: { name: 'Cat', slug: `cat-${Date.now()}` } });
  const product = await prisma.marketProduct.create({
    data: { code: `P${Date.now()}`, name: 'Prod', isActive: true, ownerStoreId: store.id, categoryId: category.id },
  });
  const listing = await prisma.marketListing.create({
    data: { productId: product.id, storeId: store.id, price: 100, inventoryQuantity: 8 },
  });

  const order = await createOrder(user.id, 'AWAITING_SUPPORT');
  const sellerOrder = await prisma.marketSellerOrder.create({
    data: { orderId: order.id, storeId: store.id, storeCode: store.code, storeName: store.name, commissionRateBp: 500, itemsSubtotal: 100, taxTotal: 0, status: 'PENDING' },
  });
  await prisma.marketOrderItem.create({
    data: { sellerOrderId: sellerOrder.id, listingId: listing.id, productId: product.id, productCode: product.code, productName: product.name, unitPrice: 100, currency: 'IRR', quantity: 2, lineSubtotal: 200 },
  });

  const token = signAccessToken({ sub: admin.id, role: admin.role, tokenVersion: admin.tokenVersion });
  // AWAITING_SUPPORT -> PAID
  let res = await fetch(`${baseUrl}/api/v1/market/admin/orders/${order.id}/status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({ status: 'PAID' }),
  });
  assert.equal(res.status, 200);
  // PAID -> REFUND_REQUESTED
  res = await fetch(`${baseUrl}/api/v1/market/admin/orders/${order.id}/status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({ status: 'REFUND_REQUESTED' }),
  });
  assert.equal(res.status, 200);
  // REFUND_REQUESTED -> REFUNDED
  res = await fetch(`${baseUrl}/api/v1/market/admin/orders/${order.id}/status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({ status: 'REFUNDED' }),
  });
  assert.equal(res.status, 200);

  const updatedListing = await prisma.marketListing.findUnique({ where: { id: listing.id } });
  assert.equal(updatedListing.inventoryQuantity, 10);

  const txs = await prisma.marketTransaction.findMany({ where: { orderId: order.id, type: 'REFUND' } });
  assert.ok(txs.length >= 1);
  assert.equal(txs[0].amount.toString(), '100');
});

test('Non-admin cannot transition order status', async () => {
  const user = await prisma.user.create({ data: { email: `u5-${Date.now()}@example.com`, password: 'x', name: 'User5', role: 'USER' } });
  const order = await createOrder(user.id, 'AWAITING_SUPPORT');

  const token = signAccessToken({ sub: user.id, role: user.role });
  const res = await fetch(`${baseUrl}/api/v1/market/admin/orders/${order.id}/status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({ status: 'PAID' }),
  });
  assert.equal(res.status, 403);
});

test('Status history returns all transitions in reverse chronological order', async () => {
  const admin = await getAdminUser();
  const user = await prisma.user.create({ data: { email: `u6-${Date.now()}@example.com`, password: 'x', name: 'User6', role: 'USER' } });
  const order = await createOrder(user.id, 'AWAITING_SUPPORT');

  const token = signAccessToken({ sub: admin.id, role: admin.role, tokenVersion: admin.tokenVersion });
  for (const status of ['PAID', 'PROCESSING', 'SHIPPED']) {
    const res = await fetch(`${baseUrl}/api/v1/market/admin/orders/${order.id}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ status }),
    });
    assert.equal(res.status, 200);
  }

  const res = await fetch(`${baseUrl}/api/v1/market/admin/orders/${order.id}/status-history`, {
    headers: { 'Authorization': `Bearer ${token}` },
  });
  assert.equal(res.status, 200);
  const json = await res.json();
  const items = json.data.items || json.items || json.data;
  assert.equal(items.length, 3);
  assert.equal(items[0].toStatus, 'SHIPPED');
  assert.equal(items[2].toStatus, 'PAID');
});

test('Invalid status string returns 400', async () => {
  const admin = await getAdminUser();
  const user = await prisma.user.create({ data: { email: `u7-${Date.now()}@example.com`, password: 'x', name: 'User7', role: 'USER' } });
  const order = await createOrder(user.id, 'AWAITING_SUPPORT');

  const token = signAccessToken({ sub: admin.id, role: admin.role, tokenVersion: admin.tokenVersion });
  const res = await fetch(`${baseUrl}/api/v1/market/admin/orders/${order.id}/status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({ status: 'INVALID_STATE_NAME' }),
  });
  assert.equal(res.status, 400);
});
