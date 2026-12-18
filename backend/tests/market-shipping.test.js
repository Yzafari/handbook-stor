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

async function makeStoreAndListing(ownerId) {
  const store = await prisma.marketStore.create({
    data: { code: `S${Date.now()}-${Math.random()}`, name: 'Store', slug: `store-${Date.now()}-${Math.random()}`, status: 'APPROVED', ownerUserId: ownerId, commissionRate: 5 },
  });
  const category = await prisma.marketCategory.create({ data: { name: 'Cat', slug: `cat-${Date.now()}-${Math.random()}` } });
  const product = await prisma.marketProduct.create({
    data: { code: `P${Date.now()}-${Math.random()}`, name: 'Prod', isActive: true, ownerStoreId: store.id, categoryId: category.id },
  });
  const listing = await prisma.marketListing.create({
    data: { productId: product.id, storeId: store.id, price: 100, inventoryQuantity: 10 },
  });
  return { store, product, listing };
}

async function makeShippableOrder(buyerId, sellerId) {
  const { store, product, listing } = await makeStoreAndListing(sellerId);
  const order = await prisma.marketOrder.create({
    data: {
      orderNumber: `GH-${Date.now()}-${Math.random()}`,
      buyerId,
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
      status: 'PROCESSING',
    },
  });
  const sellerOrder = await prisma.marketSellerOrder.create({
    data: { orderId: order.id, storeId: store.id, storeCode: store.code, storeName: store.name, commissionRateBp: 500, itemsSubtotal: 100, taxTotal: 0, status: 'CONFIRMED' },
  });
  await prisma.marketOrderItem.create({
    data: { sellerOrderId: sellerOrder.id, listingId: listing.id, productId: product.id, productCode: product.code, productName: product.name, unitPrice: 100, currency: 'IRR', quantity: 1, lineSubtotal: 100 },
  });
  return { order, sellerOrder, store, product, listing };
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

test('Seller ships order -> status becomes SHIPPED with tracking', async () => {
  const seller = await prisma.user.create({ data: { email: `seller-${Date.now()}@example.com`, password: 'x', name: 'Seller', role: 'USER' } });
  const buyer = await prisma.user.create({ data: { email: `buyer-${Date.now()}@example.com`, password: 'x', name: 'Buyer', role: 'USER' } });
  const { order, sellerOrder } = await makeShippableOrder(buyer.id, seller.id);

  const token = signAccessToken({ sub: seller.id, role: seller.role });
  const res = await fetch(`${baseUrl}/api/v1/market/seller/orders/${sellerOrder.id}/ship`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({ trackingCode: 'POST-1234-ABC', carrier: 'post' }),
  });
  assert.equal(res.status, 200);

  const updatedOrder = await prisma.marketOrder.findUnique({ where: { id: order.id } });
  assert.equal(updatedOrder.status, 'SHIPPED');
  assert.equal(updatedOrder.trackingCode, 'POST-1234-ABC');
  assert.equal(updatedOrder.carrier, 'post');
  assert.ok(updatedOrder.shippedAt, 'shippedAt should be set');

  const updatedSellerOrder = await prisma.marketSellerOrder.findUnique({ where: { id: sellerOrder.id } });
  assert.equal(updatedSellerOrder.status, 'SHIPPED');
});

test('Invalid tracking code (too short) returns 400', async () => {
  const seller = await prisma.user.create({ data: { email: `seller2-${Date.now()}@example.com`, password: 'x', name: 'Seller2', role: 'USER' } });
  const buyer = await prisma.user.create({ data: { email: `buyer2-${Date.now()}@example.com`, password: 'x', name: 'Buyer2', role: 'USER' } });
  const { sellerOrder } = await makeShippableOrder(buyer.id, seller.id);

  const token = signAccessToken({ sub: seller.id, role: seller.role });
  const res = await fetch(`${baseUrl}/api/v1/market/seller/orders/${sellerOrder.id}/ship`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({ trackingCode: 'ab', carrier: 'post' }),
  });
  assert.equal(res.status, 400);
});

test('Seller cannot ship another sellers order (403)', async () => {
  const sellerA = await prisma.user.create({ data: { email: `sa-${Date.now()}@example.com`, password: 'x', name: 'SellerA', role: 'USER' } });
  const sellerB = await prisma.user.create({ data: { email: `sb-${Date.now()}@example.com`, password: 'x', name: 'SellerB', role: 'USER' } });
  const buyer = await prisma.user.create({ data: { email: `buyer3-${Date.now()}@example.com`, password: 'x', name: 'Buyer3', role: 'USER' } });
  const { sellerOrder } = await makeShippableOrder(buyer.id, sellerA.id);

  const tokenB = signAccessToken({ sub: sellerB.id, role: sellerB.role });
  const res = await fetch(`${baseUrl}/api/v1/market/seller/orders/${sellerOrder.id}/ship`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokenB}` },
    body: JSON.stringify({ trackingCode: 'POST-1234-ABC', carrier: 'post' }),
  });
  assert.equal(res.status, 403);
});

test('Admin marks order delivered -> status=DELIVERED, deliveredAt set', async () => {
  const admin = await getAdminUser();
  const seller = await prisma.user.create({ data: { email: `seller4-${Date.now()}@example.com`, password: 'x', name: 'Seller4', role: 'USER' } });
  const buyer = await prisma.user.create({ data: { email: `buyer4-${Date.now()}@example.com`, password: 'x', name: 'Buyer4', role: 'USER' } });
  const { order } = await makeShippableOrder(buyer.id, seller.id);
  await prisma.marketOrder.update({ where: { id: order.id }, data: { status: 'SHIPPED', shippedAt: new Date(), trackingCode: 'POST-1234-ABC', carrier: 'post' } });

  const token = signAccessToken({ sub: admin.id, role: admin.role, tokenVersion: admin.tokenVersion });
  const res = await fetch(`${baseUrl}/api/v1/market/admin/orders/${order.id}/deliver`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({ note: 'delivered' }),
  });
  assert.equal(res.status, 200);

  const updated = await prisma.marketOrder.findUnique({ where: { id: order.id } });
  assert.equal(updated.status, 'DELIVERED');
  assert.ok(updated.deliveredAt, 'deliveredAt should be set');

  const logs = await prisma.marketOrderStatusLog.findMany({ where: { orderId: order.id, toStatus: 'DELIVERED' } });
  assert.ok(logs.length >= 1);
  assert.equal(logs[0].fromStatus, 'SHIPPED');
});

test('User sees tracking for own order, 403 for other user', async () => {
  const userA = await prisma.user.create({ data: { email: `ua-${Date.now()}@example.com`, password: 'x', name: 'UserA', role: 'USER' } });
  const userB = await prisma.user.create({ data: { email: `ub-${Date.now()}@example.com`, password: 'x', name: 'UserB', role: 'USER' } });
  const { order } = await makeShippableOrder(userA.id, userA.id);
  await prisma.marketOrder.update({ where: { id: order.id }, data: { status: 'SHIPPED', trackingCode: 'POST-9999-XYZ', carrier: 'post', shippedAt: new Date() } });

  const tokenB = signAccessToken({ sub: userB.id, role: userB.role });
  const resB = await fetch(`${baseUrl}/api/v1/market/user/orders/${order.id}/tracking`, {
    headers: { 'Authorization': `Bearer ${tokenB}` },
  });
  assert.equal(resB.status, 403);

  const tokenA = signAccessToken({ sub: userA.id, role: userA.role });
  const resA = await fetch(`${baseUrl}/api/v1/market/user/orders/${order.id}/tracking`, {
    headers: { 'Authorization': `Bearer ${tokenA}` },
  });
  assert.equal(resA.status, 200);
  const json = await resA.json();
  const data = json.data || json;
  assert.equal(data.trackingCode, 'POST-9999-XYZ');
});
