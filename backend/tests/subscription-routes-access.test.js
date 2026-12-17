import { describe, it, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/config/database.js';
import { activateSubscription } from '../src/services/subscription.service.js';
import { signAccessToken } from '../src/utils/jwt.util.js';
import { FEATURES } from '../src/config/plan-features.js';

// Keep the test process free of real Redis sockets, so it exits after the
// last assertion instead of retrying a dead connection.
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

// Real Express app and real database: route-level access control over HTTP.
const { default: app } = await import('../src/app.js');

const DAY_MS = 24 * 60 * 60 * 1000;

let dbReady = false;
let planId = null;
const createdUserIds = [];
const createdSubIds = [];
const createdPlanIds = [];

async function makeUser(tag, extra = {}) {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const user = await prisma.user.create({
    data: {
      email: `${tag}-${suffix}@example.com`,
      password: 'not-a-real-hash',
      name: tag,
      ...extra,
    },
    select: { id: true, role: true },
  });
  createdUserIds.push(user.id);
  return user;
}

async function makePlan(features = []) {
  const plan = await prisma.plan.create({
    data: {
      name: `route-plan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      price: 100000,
      durationDays: 30,
      features,
      isActive: true,
    },
    select: { id: true },
  });
  createdPlanIds.push(plan.id);
  return plan.id;
}

function tokenFor(user) {
  return signAccessToken({ sub: user.id, role: user.role, tokenVersion: 0 });
}

function withServer(fn) {
  return async () => {
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    try {
      await fn(`http://127.0.0.1:${server.address().port}`);
    } finally {
      await new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections?.();
      });
    }
  };
}

async function request(base, path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // keep the raw text on failure
  }
  return { status: response.status, json };
}

before(async () => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    const plan = await prisma.plan.findFirst({ select: { id: true } });
    planId = plan?.id ?? null;
    dbReady = true;
  } catch {
    dbReady = false;
  }
});

after(async () => {
  if (dbReady) {
    try {
      if (createdSubIds.length) {
        const subs = await prisma.subscription.findMany({
          where: { id: { in: createdSubIds } },
          select: { subscriptionCode: true },
        });
        const codes = subs.map((sub) => sub.subscriptionCode).filter(Boolean);
        await prisma.notification.deleteMany({ where: { subscriptionId: { in: createdSubIds } } });
        await prisma.subscriptionCodeHistory.deleteMany({
          where: {
            OR: [
              { subscriptionId: { in: createdSubIds } },
              ...(codes.length ? [{ code: { in: codes } }] : []),
            ],
          },
        });
        await prisma.subscription.deleteMany({ where: { id: { in: createdSubIds } } });
      }
      if (createdPlanIds.length) {
        await prisma.plan.deleteMany({ where: { id: { in: createdPlanIds } } });
      }
      if (createdUserIds.length) {
        await prisma.adminLog.deleteMany({ where: { adminId: { in: createdUserIds } } });
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
    } catch {
      // cleanup is best-effort
    }
  }
  await prisma.$disconnect();
});

describe('subscription management routes are SUPER_ADMIN only', () => {
  const routes = [
    { method: 'GET', path: '/api/admin/subscriptions' },
    { method: 'GET', path: '/api/admin/subscriptions/check-code?code=140500000' },
    { method: 'PATCH', path: '/api/admin/subscriptions/:id/code', body: { code: '140500001' } },
    { method: 'POST', path: '/api/admin/subscriptions/gift', body: {} },
    { method: 'POST', path: '/api/admin/subscriptions/activate-payment', body: {} },
    { method: 'GET', path: '/api/admin/subscriptions/:id' },
    { method: 'POST', path: '/api/admin/subscriptions/:id/extend', body: {} },
    { method: 'PATCH', path: '/api/admin/subscriptions/:id/dates', body: {} },
    { method: 'POST', path: '/api/admin/subscriptions/:id/suspend', body: {} },
    { method: 'POST', path: '/api/admin/subscriptions/:id/resume', body: {} },
    { method: 'POST', path: '/api/admin/subscriptions/:id/cancel', body: {} },
  ];

  it('rejects ADMIN and regular USER with 403 on every subscription management route', withServer(async (base) => {
    if (!dbReady) return;
    const admin = await makeUser('route-admin', { role: 'ADMIN' });
    const user = await makeUser('route-user', { role: 'USER' });
    const adminToken = tokenFor(admin);
    const userToken = tokenFor(user);

    for (const route of routes) {
      const path = route.path.replace(':id', 'nonexistent-sub-id');
      for (const [label, token] of [['ADMIN', adminToken], ['USER', userToken]]) {
        const res = await request(base, path, { method: route.method, body: route.body, token });
        assert.equal(res.status, 403, `${label} must be forbidden on ${route.method} ${route.path}`);
        assert.equal(res.json?.code, 'FORBIDDEN');
      }
    }
  }));

  it('rejects unauthenticated requests with 401 on subscription management routes', withServer(async (base) => {
    if (!dbReady) return;
    for (const route of routes) {
      const path = route.path.replace(':id', 'nonexistent-sub-id');
      const res = await request(base, path, { method: route.method, body: route.body });
      assert.equal(res.status, 401, `anonymous must be unauthorized on ${route.method} ${route.path}`);
    }
  }));

  it('allows SUPER_ADMIN to list and open subscription details', withServer(async (base) => {
    if (!dbReady || !planId) return;
    const superAdmin = await makeUser('route-super', { role: 'SUPER_ADMIN' });
    const user = await makeUser('route-target');
    const sub = await activateSubscription(prisma, { userId: user.id, planId, durationDays: 30 });
    createdSubIds.push(sub.id);
    const token = tokenFor(superAdmin);

    const list = await request(base, '/api/admin/subscriptions', { token });
    assert.equal(list.status, 200, list.json?.message);

    const detail = await request(base, `/api/admin/subscriptions/${sub.id}`, { token });
    assert.equal(detail.status, 200, detail.json?.message);
    assert.equal(detail.json?.data?.subscription?.id ?? detail.json?.data?.id, sub.id);
  }));

  it('does not expose a route for a user to cancel their own subscription', withServer(async (base) => {
    if (!dbReady) return;
    const user = await makeUser('route-self');
    const token = tokenFor(user);

    const cancel = await request(base, '/api/subscriptions/me/cancel', { method: 'POST', token });
    assert.equal(cancel.status, 404, 'cancel route is removed');

    const me = await request(base, '/api/subscriptions/me', { token });
    assert.equal(me.status, 200, me.json?.message);
  }));
});

describe('plan feature access on real routes', () => {
  it('restricts plan features on server routes and lets ADMIN pass', withServer(async (base) => {
    if (!dbReady) return;
    const restrictedPlanId = await makePlan([FEATURES.TECHNICAL_TOOLS]);
    const admin = await makeUser('route-feature-admin', { role: 'ADMIN' });
    const restrictedUser = await makeUser('route-feature-user');
    const openUser = await makeUser('route-feature-open');
    const openPlanId = await makePlan([]);

    const restrictedSub = await activateSubscription(prisma, {
      userId: restrictedUser.id,
      planId: restrictedPlanId,
      durationDays: 30,
    });
    createdSubIds.push(restrictedSub.id);
    const openSub = await activateSubscription(prisma, {
      userId: openUser.id,
      planId: openPlanId,
      durationDays: 30,
    });
    createdSubIds.push(openSub.id);

    const restrictedToken = tokenFor(restrictedUser);
    const adminToken = tokenFor(admin);
    const openToken = tokenFor(openUser);

    // Allowed feature in the restricted plan reaches the controller.
    const history = await request(base, '/api/calculation-history', { token: restrictedToken });
    assert.equal(history.status, 200, history.json?.message);

    // Features outside the plan are blocked by the server before validation/controller.
    const projects = await request(base, '/api/v1/projects', { token: restrictedToken });
    assert.equal(projects.status, 403, projects.json?.message);
    assert.equal(projects.json?.code, 'FEATURE_NOT_IN_PLAN');

    const safety = await request(base, '/api/v1/safety-messages/messages', {
      method: 'POST',
      body: {},
      token: restrictedToken,
    });
    assert.equal(safety.status, 403);
    assert.equal(safety.json?.code, 'FEATURE_NOT_IN_PLAN');

    // /users/me/access reflects the same server-side policy.
    const access = await request(base, '/api/v1/users/me/access', { token: restrictedToken });
    assert.equal(access.status, 200);
    assert.equal(access.json?.data?.all, false);
    assert.deepEqual(access.json?.data?.features, [FEATURES.TECHNICAL_TOOLS]);

    // ADMIN bypasses plan restrictions.
    const adminProjects = await request(base, '/api/v1/projects', { token: adminToken });
    assert.equal(adminProjects.status, 200, adminProjects.json?.message);

    // Empty feature list stays default-open: no feature is locked.
    const openProjects = await request(base, '/api/v1/projects', { token: openToken });
    assert.equal(openProjects.status, 200, openProjects.json?.message);
  }));
});
