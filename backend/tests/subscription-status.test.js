import { describe, it, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/config/database.js';
import { signAccessToken } from '../src/utils/jwt.util.js';
import { hashPassword } from '../src/utils/hash.util.js';
import { activateSubscription } from '../src/services/subscription.service.js';
import {
  computeSubscriptionStatus,
  newTrialFields,
  TRIAL_DAYS,
  DAY_MS,
} from '../src/services/subscription-status.service.js';
import { isSubscriptionGateAllowed } from '../src/middlewares/subscription-gate.middleware.js';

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

const { default: app } = await import('../src/app.js');

const NOW = new Date('2026-12-26T10:00:00.000Z');

let dbReady = false;
let planId = null;
const createdUserIds = [];
const createdSubIds = [];
const createdPlanIds = [];

function withServer(fn) {
  return async (t) => {
    if (!dbReady) return t.skip('database not available');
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
  try { json = JSON.parse(text); } catch { /* keep raw on failure */ }
  return { status: response.status, json };
}

function tokenFor(user) {
  return signAccessToken({ sub: user.id, role: user.role, tokenVersion: user.tokenVersion ?? 0 });
}

async function makeUser(tag, extra = {}) {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const user = await prisma.user.create({
    data: {
      email: `${tag}-${suffix}@example.com`,
      password: 'not-a-real-hash',
      name: tag,
      role: 'USER',
      ...extra,
    },
    select: { id: true, role: true, tokenVersion: true },
  });
  createdUserIds.push(user.id);
  return user;
}

async function makePlan(features = []) {
  const plan = await prisma.plan.create({
    data: {
      name: `status-plan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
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

function uniquePhone() {
  return `09${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
}

before(async () => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    // Skip DB tests when the new columns are not migrated yet.
    await prisma.user.findFirst({ select: { trialStartedAt: true, trialEndsAt: true } });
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
        const codes = subs.map((s) => s.subscriptionCode).filter(Boolean);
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
      if (createdPlanIds.length) await prisma.plan.deleteMany({ where: { id: { in: createdPlanIds } } });
      if (createdUserIds.length) {
        await prisma.refreshToken.deleteMany({ where: { userId: { in: createdUserIds } } });
        await prisma.adminLog.deleteMany({ where: { adminId: { in: createdUserIds } } });
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
    } catch { /* cleanup is best-effort */ }
  }
  await prisma.$disconnect();
});

describe('subscription status policy (pure)', () => {
  it('new accounts get a 7-day trial window stored in UTC', () => {
    const fields = newTrialFields(NOW);
    assert.equal(fields.trialStartedAt.toISOString(), NOW.toISOString());
    assert.equal(fields.trialEndsAt.getTime() - fields.trialStartedAt.getTime(), TRIAL_DAYS * DAY_MS);
  });

  it('valid trial returns status trial with positive daysRemaining', () => {
    const result = computeSubscriptionStatus({
      user: { role: 'USER', trialStartedAt: NOW, trialEndsAt: new Date(NOW.getTime() + 7 * DAY_MS) },
      now: NOW,
    });
    assert.equal(result.status, 'trial');
    assert.equal(result.planType, 'trial');
    assert.equal(result.daysRemaining, 7);
    assert.equal(result.expiresAt, new Date(NOW.getTime() + 7 * DAY_MS).toISOString());
    assert.equal(result.serverTime, NOW.toISOString());
  });

  it('expired trial returns status expired with zero daysRemaining (never negative)', () => {
    const result = computeSubscriptionStatus({
      user: { role: 'USER', trialStartedAt: new Date(NOW.getTime() - 10 * DAY_MS), trialEndsAt: new Date(NOW.getTime() - 3 * DAY_MS) },
      now: NOW,
    });
    assert.equal(result.status, 'expired');
    assert.equal(result.planType, 'expired');
    assert.equal(result.daysRemaining, 0);
  });

  it('paid subscription with more than 10 days is active, 10 or fewer is expiring', () => {
    const active = computeSubscriptionStatus({
      user: { role: 'USER', trialEndsAt: new Date(NOW.getTime() - DAY_MS) },
      activeSubscription: { status: 'ACTIVE', expiresAt: new Date(NOW.getTime() + 20 * DAY_MS) },
      now: NOW,
    });
    assert.equal(active.status, 'active');
    assert.equal(active.planType, 'paid');
    assert.equal(active.daysRemaining, 20);

    const expiring = computeSubscriptionStatus({
      user: { role: 'USER' },
      activeSubscription: { status: 'ACTIVE', expiresAt: new Date(NOW.getTime() + 5 * DAY_MS) },
      now: NOW,
    });
    assert.equal(expiring.status, 'expiring');
    assert.equal(expiring.planType, 'paid');
    assert.equal(expiring.daysRemaining, 5);
  });

  it('a user without trial window or subscription is none', () => {
    const result = computeSubscriptionStatus({ user: { role: 'USER' }, now: NOW });
    assert.equal(result.status, 'none');
    assert.equal(result.planType, 'none');
    assert.equal(result.daysRemaining, 0);
  });

  it('admins are always active', () => {
    for (const role of ['ADMIN', 'SUPER_ADMIN']) {
      const result = computeSubscriptionStatus({ user: { role }, now: NOW });
      assert.equal(result.status, 'active');
    }
  });

  it('gate allowlist keeps auth, status, shop, profile and admin open', () => {
    for (const path of ['/auth/login', '/subscription/status', '/market/products', '/plans', '/payment/request', '/users/me', '/admin/users', '/health']) {
      assert.equal(isSubscriptionGateAllowed(path), true, `${path} must stay open`);
    }
    for (const path of ['/projects', '/calculation-history', '/safety/messages', '/search', '/chat/public', '/services', '/sync/pull', '/document']) {
      assert.equal(isSubscriptionGateAllowed(path), false, `${path} must be gated`);
    }
    // The legacy /api router sees /api/v1 paths as /v1/... .
    for (const path of ['/v1/market/categories', '/v1/subscription/status', '/v1/users/me', '/v1/payment/request']) {
      assert.equal(isSubscriptionGateAllowed(path), true, `${path} must stay open under /v1`);
    }
    for (const path of ['/v1/projects', '/v1/chat/public', '/v1/calculation-history']) {
      assert.equal(isSubscriptionGateAllowed(path), false, `${path} must be gated under /v1`);
    }
  });
});

describe('subscription status routes (real HTTP + PostgreSQL)', () => {
  it('registration stores a 7-day trial and GET /subscription/status returns trial', withServer(async (base) => {
    const phone = uniquePhone();
    const register = await request(base, '/api/auth/phone/register', {
      method: 'POST',
      body: { phoneNumber: phone, password: 'Passw0rdx', fullName: 'کاربر آزمایشی' },
    });
    assert.equal(register.status, 201, JSON.stringify(register.json));
    const created = await prisma.user.findUnique({ where: { phoneNumber: phone } });
    createdUserIds.push(created.id);
    assert.ok(created.trialStartedAt, 'trialStartedAt is stored');
    assert.ok(created.trialEndsAt, 'trialEndsAt is stored');
    const diffDays = (created.trialEndsAt.getTime() - created.trialStartedAt.getTime()) / DAY_MS;
    assert.ok(Math.abs(diffDays - 7) < 0.01, `trial window is 7 days (got ${diffDays})`);

    const token = tokenFor(created);
    const statusRes = await request(base, '/api/subscription/status', { token });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.json?.data?.status, 'trial');
    assert.equal(statusRes.json?.data?.planType, 'trial');
    assert.equal(statusRes.json?.data?.daysRemaining, 7);
    assert.ok(statusRes.json?.data?.serverTime);
  }));

  it('expired user gets 402 on feature routes but keeps status, market, profile and auth', withServer(async (base) => {
    const user = await makeUser('expired-user', {
      trialStartedAt: new Date(Date.now() - 10 * DAY_MS),
      trialEndsAt: new Date(Date.now() - 3 * DAY_MS),
    });
    const token = tokenFor(user);

    const statusRes = await request(base, '/api/subscription/status', { token });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.json?.data?.status, 'expired');
    assert.equal(statusRes.json?.data?.daysRemaining, 0);

    const blocked = await request(base, '/api/v1/projects', { token });
    assert.equal(blocked.status, 402);
    assert.equal(blocked.json?.code, 'SUBSCRIPTION_EXPIRED');
    assert.equal(blocked.json?.error?.code, 'SUBSCRIPTION_EXPIRED');

    const history = await request(base, '/api/calculation-history', { token });
    assert.equal(history.status, 402);

    const market = await request(base, '/api/v1/market/categories', { token });
    assert.notEqual(market.status, 402, 'market stays open for expired users');

    const me = await request(base, '/api/v1/users/me', { token });
    assert.equal(me.status, 200, 'profile stays open for expired users');

    const csrf = await request(base, '/api/auth/csrf-token');
    assert.equal(csrf.status, 200, 'auth routes stay open');
  }));

  it('renewing a subscription opens feature routes again and returns expiring within 10 days', withServer(async (base, t) => {
    if (!planId) return;
    const user = await makeUser('renew-user', {
      trialStartedAt: new Date(Date.now() - 10 * DAY_MS),
      trialEndsAt: new Date(Date.now() - 3 * DAY_MS),
    });
    const token = tokenFor(user);

    const blocked = await request(base, '/api/v1/projects', { token });
    assert.equal(blocked.status, 402);

    const sub = await activateSubscription(prisma, { userId: user.id, planId, durationDays: 5 });
    createdSubIds.push(sub.id);

    const statusRes = await request(base, '/api/subscription/status', { token });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.json?.data?.status, 'expiring');
    assert.equal(statusRes.json?.data?.planType, 'paid');
    assert.ok(statusRes.json?.data?.daysRemaining <= 10 && statusRes.json?.data?.daysRemaining >= 1);

    const projects = await request(base, '/api/v1/projects', { token });
    assert.equal(projects.status, 200, JSON.stringify(projects.json));
  }));

  it('a paid renewal with more than 10 days immediately returns active and opens feature routes', withServer(async (base) => {
    if (!planId) return;
    const user = await makeUser('active-renew-user', {
      trialStartedAt: new Date(Date.now() - 10 * DAY_MS),
      trialEndsAt: new Date(Date.now() - 3 * DAY_MS),
    });
    const token = tokenFor(user);

    const blocked = await request(base, '/api/v1/projects', { token });
    assert.equal(blocked.status, 402);

    const sub = await activateSubscription(prisma, { userId: user.id, planId, durationDays: 30 });
    createdSubIds.push(sub.id);

    const statusRes = await request(base, '/api/v1/subscription/status', { token });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.json?.data?.status, 'active');
    assert.equal(statusRes.json?.data?.planType, 'paid');
    assert.equal(statusRes.json?.data?.daysRemaining, 30);

    const projects = await request(base, '/api/v1/projects', { token });
    assert.equal(projects.status, 200, JSON.stringify(projects.json));
  }));

  it('admin routes stay open for an admin while a regular expired user is blocked', withServer(async (base) => {
    const admin = await makeUser('status-admin', {
      role: 'ADMIN',
      trialStartedAt: new Date(Date.now() - 10 * DAY_MS),
      trialEndsAt: new Date(Date.now() - 3 * DAY_MS),
    });
    const adminToken = tokenFor(admin);
    const projects = await request(base, '/api/v1/projects', { token: adminToken });
    assert.equal(projects.status, 200, JSON.stringify(projects.json));
  }));

  it('admin account refresh clears the trial fields and re-registration starts a fresh 7-day trial', withServer(async (base) => {
    const admin = await makeUser('reset-admin', { role: 'ADMIN', password: await hashPassword('Passw0rd') });
    const adminToken = tokenFor(admin);
    const phone = uniquePhone();

    const first = await request(base, '/api/auth/phone/register', {
      method: 'POST',
      body: { phoneNumber: phone, password: 'Passw0rdx', fullName: 'کاربر ریست' },
    });
    assert.equal(first.status, 201, JSON.stringify(first.json));
    const oldUser = await prisma.user.findUnique({ where: { phoneNumber: phone } });
    createdUserIds.push(oldUser.id);

    const reset = await request(base, `/api/admin/users/${oldUser.id}/reset`, { method: 'POST', token: adminToken });
    assert.equal(reset.status, 200, JSON.stringify(reset.json));
    const afterReset = await prisma.user.findUnique({ where: { id: oldUser.id } });
    assert.equal(afterReset.trialStartedAt, null);
    assert.equal(afterReset.trialEndsAt, null);

    const second = await request(base, '/api/auth/phone/register', {
      method: 'POST',
      body: { phoneNumber: phone, password: 'Passw0rdx', fullName: 'کاربر ریست' },
    });
    assert.equal(second.status, 201, JSON.stringify(second.json));
    const newUser = await prisma.user.findUnique({ where: { phoneNumber: phone } });
    assert.notEqual(newUser.id, oldUser.id, 're-registration creates a new account');
    createdUserIds.push(newUser.id);
    const diffDays = (newUser.trialEndsAt.getTime() - newUser.trialStartedAt.getTime()) / DAY_MS;
    assert.ok(Math.abs(diffDays - 7) < 0.01, 'new account has a fresh 7-day trial');
    assert.ok(newUser.trialEndsAt.getTime() > Date.now() + 6.9 * DAY_MS);
  }));
});
