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

async function makeSettlement(sellerId, status = 'PENDING') {
  const store = await prisma.marketStore.create({
    data: { code: `S${Date.now()}-${Math.random()}`, name: 'Store', slug: `store-${Date.now()}-${Math.random()}`, status: 'APPROVED', ownerUserId: sellerId, commissionRate: 5 },
  });
  const buyer = await prisma.user.create({ data: { email: `buyer-${Date.now()}-${Math.random()}@example.com`, password: 'x', name: 'Buyer', role: 'USER' } });
  const order = await prisma.marketOrder.create({
    data: {
      orderNumber: `GH-${Date.now()}-${Math.random()}`,
      buyerId: buyer.id,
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
      status: 'PAID',
    },
  });
  const settlement = await prisma.marketSettlement.create({
    data: {
      sellerId: store.id,
      orderId: order.id,
      grossAmount: 100,
      commissionRate: 5,
      commissionAmount: 5,
      netAmount: 95,
      status,
    },
  });
  return { store, buyer, order, settlement, sellerId };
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

test('Admin approves PENDING settlement', async () => {
  const admin = await getAdminUser();
  const seller = await prisma.user.create({ data: { email: `seller-${Date.now()}@example.com`, password: 'x', name: 'Seller', role: 'USER' } });
  const { settlement } = await makeSettlement(seller.id, 'PENDING');

  const token = signAccessToken({ sub: admin.id, role: admin.role, tokenVersion: admin.tokenVersion });
  const res = await fetch(`${baseUrl}/api/v1/market/admin/settlements/${settlement.id}/approve`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}` },
  });
  assert.equal(res.status, 200);

  const updated = await prisma.marketSettlement.findUnique({ where: { id: settlement.id } });
  assert.equal(updated.status, 'APPROVED');
  assert.ok(updated.approvedAt, 'approvedAt should be set');
  assert.equal(updated.approvedBy, admin.id);
});

test('Admin cannot approve already-APPROVED settlement (409)', async () => {
  const admin = await getAdminUser();
  const seller = await prisma.user.create({ data: { email: `seller2-${Date.now()}@example.com`, password: 'x', name: 'Seller2', role: 'USER' } });
  const { settlement } = await makeSettlement(seller.id, 'APPROVED');

  const token = signAccessToken({ sub: admin.id, role: admin.role, tokenVersion: admin.tokenVersion });
  const res = await fetch(`${baseUrl}/api/v1/market/admin/settlements/${settlement.id}/approve`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}` },
  });
  assert.equal(res.status, 409);
});

test('Admin marks APPROVED settlement PAID with paymentRef', async () => {
  const admin = await getAdminUser();
  const seller = await prisma.user.create({ data: { email: `seller3-${Date.now()}@example.com`, password: 'x', name: 'Seller3', role: 'USER' } });
  const { settlement } = await makeSettlement(seller.id, 'APPROVED');

  const token = signAccessToken({ sub: admin.id, role: admin.role, tokenVersion: admin.tokenVersion });
  const res = await fetch(`${baseUrl}/api/v1/market/admin/settlements/${settlement.id}/mark-paid`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({ paymentRef: 'BANK-123456' }),
  });
  assert.equal(res.status, 200);

  const updated = await prisma.marketSettlement.findUnique({ where: { id: settlement.id } });
  assert.equal(updated.status, 'PAID');
  assert.ok(updated.paidAt, 'paidAt should be set');
  assert.equal(updated.paymentRef, 'BANK-123456');
});

test('Admin cannot mark PENDING settlement PAID (must approve first)', async () => {
  const admin = await getAdminUser();
  const seller = await prisma.user.create({ data: { email: `seller4-${Date.now()}@example.com`, password: 'x', name: 'Seller4', role: 'USER' } });
  const { settlement } = await makeSettlement(seller.id, 'PENDING');

  const token = signAccessToken({ sub: admin.id, role: admin.role, tokenVersion: admin.tokenVersion });
  const res = await fetch(`${baseUrl}/api/v1/market/admin/settlements/${settlement.id}/mark-paid`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({ paymentRef: 'BANK-123456' }),
  });
  assert.equal(res.status, 409);
});

test('Mark-paid creates MarketTransaction type=SETTLEMENT', async () => {
  const admin = await getAdminUser();
  const seller = await prisma.user.create({ data: { email: `seller5-${Date.now()}@example.com`, password: 'x', name: 'Seller5', role: 'USER' } });
  const { settlement, order } = await makeSettlement(seller.id, 'APPROVED');

  const token = signAccessToken({ sub: admin.id, role: admin.role, tokenVersion: admin.tokenVersion });
  const res = await fetch(`${baseUrl}/api/v1/market/admin/settlements/${settlement.id}/mark-paid`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({ paymentRef: 'BANK-654321' }),
  });
  assert.equal(res.status, 200);

  const txs = await prisma.marketTransaction.findMany({ where: { orderId: order.id, type: 'SETTLEMENT' } });
  assert.ok(txs.length >= 1);
  assert.equal(txs[0].amount.toString(), '95');
  assert.equal(txs[0].status, 'SUCCESS');
  assert.equal(txs[0].gatewayRef, 'BANK-654321');
});

test('Seller sees only their own settlements', async () => {
  const sellerA = await prisma.user.create({ data: { email: `sa-${Date.now()}@example.com`, password: 'x', name: 'SellerA', role: 'USER' } });
  const sellerB = await prisma.user.create({ data: { email: `sb-${Date.now()}@example.com`, password: 'x', name: 'SellerB', role: 'USER' } });
  await makeSettlement(sellerA.id, 'PENDING');
  await makeSettlement(sellerB.id, 'PENDING');

  const tokenA = signAccessToken({ sub: sellerA.id, role: sellerA.role });
  const res = await fetch(`${baseUrl}/api/v1/market/seller/settlements`, {
    headers: { 'Authorization': `Bearer ${tokenA}` },
  });
  assert.equal(res.status, 200);
  const json = await res.json();
  const items = json.data?.items || json.items || [];
  assert.equal(items.length, 1);
});
