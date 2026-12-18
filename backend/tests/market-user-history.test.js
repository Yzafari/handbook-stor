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

async function cleanup() {
  await prisma.marketTransaction.deleteMany({});
  await prisma.marketOrderItem.deleteMany({});
  await prisma.marketSellerOrder.deleteMany({});
  await prisma.marketOrder.deleteMany({});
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

async function createUser() {
  return prisma.user.create({
    data: { email: `u-${Date.now()}-${Math.random()}@example.com`, password: 'x', name: 'User', role: 'USER' },
  });
}

async function createOrder(userId, status = 'PAID') {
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
      termsVersion: '1',
      termsAcceptedAt: new Date(),
      status,
    },
  });
}

test('GET /user/orders returns only current users orders', async () => {
  await cleanup();
  const userA = await createUser();
  const userB = await createUser();
  const o1 = await createOrder(userA.id);
  const o2 = await createOrder(userA.id);
  await createOrder(userB.id);

  const tokenA = signAccessToken({ sub: userA.id, role: userA.role });
  const res = await fetch(`${baseUrl}/api/v1/market/user/orders`, {
    headers: { 'Authorization': `Bearer ${tokenA}` },
  });
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.data.items.length, 2);
  const ids = json.data.items.map((i) => i.id);
  assert.ok(!ids.includes((await prisma.marketOrder.findFirst({ where: { buyerId: userB.id } })).id));
});

test('GET /user/orders supports status filter and pagination', async () => {
  await cleanup();
  const userA = await createUser();
  await createOrder(userA.id, 'PAID');
  await createOrder(userA.id, 'PAID');
  await createOrder(userA.id, 'AWAITING_SUPPORT');

  const tokenA = signAccessToken({ sub: userA.id, role: userA.role });
  const paidRes = await fetch(`${baseUrl}/api/v1/market/user/orders?status=PAID`, {
    headers: { 'Authorization': `Bearer ${tokenA}` },
  });
  const paidJson = await paidRes.json();
  assert.equal(paidJson.data.items.length, 2);

  const pendingRes = await fetch(`${baseUrl}/api/v1/market/user/orders?status=AWAITING_SUPPORT`, {
    headers: { 'Authorization': `Bearer ${tokenA}` },
  });
  const pendingJson = await pendingRes.json();
  assert.equal(pendingJson.data.items.length, 1);

  const pageRes = await fetch(`${baseUrl}/api/v1/market/user/orders?page=1&limit=1`, {
    headers: { 'Authorization': `Bearer ${tokenA}` },
  });
  const pageJson = await pageRes.json();
  assert.equal(pageJson.data.items.length, 1);
});

test('GET /user/orders/:id returns 403 for another users order', async () => {
  await cleanup();
  const userA = await createUser();
  const userB = await createUser();
  const order = await createOrder(userA.id);

  const tokenB = signAccessToken({ sub: userB.id, role: userB.role });
  const res = await fetch(`${baseUrl}/api/v1/market/user/orders/${order.id}`, {
    headers: { 'Authorization': `Bearer ${tokenB}` },
  });
  assert.equal(res.status, 403);
});

test('GET /user/transactions returns only current users transactions', async () => {
  await cleanup();
  const userA = await createUser();
  const userB = await createUser();
  await prisma.marketTransaction.create({ data: { userId: userA.id, type: 'PAYMENT', amount: 10, status: 'SUCCESS' } });
  await prisma.marketTransaction.create({ data: { userId: userA.id, type: 'PAYMENT', amount: 20, status: 'SUCCESS' } });
  await prisma.marketTransaction.create({ data: { userId: userB.id, type: 'PAYMENT', amount: 30, status: 'SUCCESS' } });
  await prisma.marketTransaction.create({ data: { userId: userB.id, type: 'PAYMENT', amount: 40, status: 'SUCCESS' } });

  const tokenA = signAccessToken({ sub: userA.id, role: userA.role });
  const res = await fetch(`${baseUrl}/api/v1/market/user/transactions`, {
    headers: { 'Authorization': `Bearer ${tokenA}` },
  });
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.data.items.length, 2);
});

test('unauthenticated user receives 401 on all /user endpoints', async () => {
  await cleanup();
  const res1 = await fetch(`${baseUrl}/api/v1/market/user/orders`);
  assert.equal(res1.status, 401);
  const res2 = await fetch(`${baseUrl}/api/v1/market/user/orders/fake-id`);
  assert.equal(res2.status, 401);
  const res3 = await fetch(`${baseUrl}/api/v1/market/user/transactions`);
  assert.equal(res3.status, 401);
});
