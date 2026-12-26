import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword } from '../src/utils/hash.util.js';

// HTTP-level tests for "last login wins":
// a new login with the right phone and password revokes the old session and
// issues a new one. Tests use the real Express app and router; only the
// database and Redis are stubbed.
const USERS = new Map();
const TOKENS = new Map();

const prismaStub = {
  adminLog: { create: async () => ({}) },
  user: {
    findUnique: async ({ where }) => {
      if (where.email) return [...USERS.values()].find((u) => u.email === where.email) ?? null;
      if (where.phoneNumber) return USERS.get(where.phoneNumber) ?? null;
      if (where.id) return [...USERS.values()].find((u) => u.id === where.id) ?? null;
      return null;
    },
    create: async ({ data }) => {
      const record = {
        id: `user-${USERS.size + 1}`,
        email: data.email ?? null,
        phoneNumber: data.phoneNumber ?? null,
        phoneHash: data.phoneHash ?? null,
        password: data.password,
        name: data.name,
        role: data.role ?? 'USER',
        jobRole: null,
        province: null,
        isActive: true,
        tokenVersion: 0,
        failedLoginCount: 0,
        lockedUntil: null,
        createdAt: new Date(),
      };
      USERS.set(record.phoneNumber, record);
      return record;
    },
    update: async ({ where, data }) => {
      const target = [...USERS.values()].find((u) => u.id === where.id);
      if (!target) throw new Error('not found');
      for (const [key, value] of Object.entries(data)) {
        if (value && typeof value === 'object' && 'increment' in value) {
          target[key] = (target[key] ?? 0) + value.increment;
        } else {
          target[key] = value;
        }
      }
      return target;
    },
  },
  refreshToken: {
    findUnique: async ({ where }) =>
      [...TOKENS.values()].find((t) => t.tokenHash === where.tokenHash) ?? null,
    create: async ({ data }) => {
      const record = { ...data, revokedAt: null };
      TOKENS.set(record.tokenHash, record);
      return record;
    },
    updateMany: async ({ where, data }) => {
      let count = 0;
      for (const token of TOKENS.values()) {
        const match =
          (!where.userId || token.userId === where.userId) &&
          (where.revokedAt === null ? token.revokedAt === null : true);
        if (match && data.revokedAt) {
          token.revokedAt = data.revokedAt;
          count += 1;
        }
      }
      return { count };
    },
  },
  subscription: { findFirst: async () => null },
  $transaction: async (ops) => {
    if (typeof ops === 'function') return ops(prismaStub);
    const results = [];
    for (const op of ops) results.push(await op);
    return results;
  },
};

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
mock.module('../src/config/database.js', {
  defaultExport: prismaStub,
  namedExports: { prisma: prismaStub },
});

const { default: app } = await import('../src/app.js');
const { default: jwt } = await import('jsonwebtoken');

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

async function request(base, path, { method = 'POST', body, headers = {} } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: response.status, json };
}

function tokenVersionOf(token) {
  return jwt.decode(token)?.tokenVersion;
}

const PHONE = '09121234567';
const PASSWORD = 'Passw0rd';

test('first login succeeds', withServer(async (base) => {
  USERS.clear();
  TOKENS.clear();

  const res = await request(base, '/api/auth/phone', {
    body: { phoneNumber: PHONE, password: PASSWORD, mode: 'auto' },
  });
  assert.equal(res.status, 201, res.json?.message);
  assert.ok(res.json.data.accessToken);
  assert.ok(res.json.data.refreshToken);
}));

test('second login with the same correct password succeeds and revokes the first session', withServer(async (base) => {
  USERS.clear();
  TOKENS.clear();

  const first = await request(base, '/api/auth/phone', {
    body: { phoneNumber: PHONE, password: PASSWORD, mode: 'auto' },
  });
  assert.equal(first.status, 201, first.json?.message);
  const firstToken = first.json.data.accessToken;
  const firstRefresh = first.json.data.refreshToken;

  const second = await request(base, '/api/auth/phone', {
    body: { phoneNumber: PHONE, password: PASSWORD, mode: 'login' },
  });
  assert.equal(second.status, 200, second.json?.message);
  assert.notEqual(second.json.code, 'SESSION_CONFLICT');
  assert.doesNotMatch(second.json?.message ?? '', /از نشست قبلی خارج|دستگاه قبلی/);
  assert.ok(second.json.data.accessToken);
  assert.ok(second.json.data.refreshToken);

  // Only the new refresh token stays active.
  const active = [...TOKENS.values()].filter((t) => t.revokedAt === null);
  assert.equal(active.length, 1, 'exactly one active session remains');

  // Every active web/mobile token of the user is revoked.
  const userId = first.json.data.user.id;
  const revokedOld = [...TOKENS.values()].filter((t) => t.userId === userId && t.tokenHash !== active[0].tokenHash);
  assert.equal(revokedOld.length, 1);
  assert.ok(revokedOld[0].revokedAt instanceof Date);

  // The old refresh token cannot be used again.
  const oldRefresh = await request(base, '/api/v1/auth/refresh', {
    body: { refreshToken: firstRefresh },
  });
  assert.equal(oldRefresh.status, 401, oldRefresh.json?.message);

  // The old access token carries an older session version than the user now has.
  assert.equal(tokenVersionOf(firstToken), 1);
  assert.equal(tokenVersionOf(second.json.data.accessToken), 2);
  assert.equal(USERS.get(PHONE).tokenVersion, 2);

  // The old access token is rejected by the auth middleware.
  const meWithOld = await request(base, '/api/auth/me', {
    method: 'GET',
    headers: { Authorization: `Bearer ${firstToken}` },
  });
  assert.equal(meWithOld.status, 401, meWithOld.json?.message);

  // The new access token works.
  const meWithNew = await request(base, '/api/auth/me', {
    method: 'GET',
    headers: { Authorization: `Bearer ${second.json.data.accessToken}` },
  });
  assert.equal(meWithNew.status, 200, meWithNew.json?.message);
}));

test('a wrong password does not revoke the current session and returns the same generic error', withServer(async (base) => {
  USERS.clear();
  TOKENS.clear();

  const first = await request(base, '/api/auth/phone', {
    body: { phoneNumber: PHONE, password: PASSWORD, mode: 'auto' },
  });
  assert.equal(first.status, 201, first.json?.message);
  const tokensBefore = TOKENS.size;

  const wrongPassword = await request(base, '/api/auth/phone', {
    body: { phoneNumber: PHONE, password: 'WrongPass1', mode: 'login' },
  });
  assert.equal(wrongPassword.status, 401);
  assert.equal(wrongPassword.json?.success, false);
  assert.equal(TOKENS.size, tokensBefore, 'a failed login creates no new session');

  // The session from the first login is still active.
  const userId = first.json.data.user.id;
  const active = [...TOKENS.values()].filter((t) => t.userId === userId && t.revokedAt === null);
  assert.equal(active.length, 1, 'previous session stays active after a wrong password');
  assert.equal(USERS.get(PHONE).tokenVersion, 1, 'session version does not change on a failed login');

  const meWithFirst = await request(base, '/api/auth/me', {
    method: 'GET',
    headers: { Authorization: `Bearer ${first.json.data.accessToken}` },
  });
  assert.equal(meWithFirst.status, 200, meWithFirst.json?.message);

  // An unknown number gives the same generic message as a wrong password.
  const unknown = await request(base, '/api/auth/phone', {
    body: { phoneNumber: '09120000000', password: 'WrongPass1', mode: 'login' },
  });
  assert.equal(unknown.status, 401);
  assert.equal(unknown.json?.message, wrongPassword.json?.message);
}));

test('email login uses the same shared session logic and revokes the first session', withServer(async (base) => {
  USERS.clear();
  TOKENS.clear();
  const email = 'email-user@example.com';

  const registered = await request(base, '/api/auth/register', {
    body: { email, password: PASSWORD, fullName: 'Email User' },
  });
  assert.equal(registered.status, 201, registered.json?.message);

  const first = await request(base, '/api/auth/login', {
    body: { email, password: PASSWORD },
  });
  assert.equal(first.status, 200, first.json?.message);
  const firstToken = first.json.data.token;

  const second = await request(base, '/api/auth/login', {
    body: { email, password: PASSWORD },
  });
  assert.equal(second.status, 200, second.json?.message);

  const active = [...TOKENS.values()].filter((t) => t.revokedAt === null);
  assert.equal(active.length, 1, 'email login keeps only the newest session');
  assert.equal(tokenVersionOf(second.json.data.token), 2);

  const meWithOld = await request(base, '/api/auth/me', {
    method: 'GET',
    headers: { Authorization: `Bearer ${firstToken}` },
  });
  assert.equal(meWithOld.status, 401, meWithOld.json?.message);
}));

test('two concurrent logins leave exactly one active session', withServer(async (base) => {
  USERS.clear();
  TOKENS.clear();

  const created = await request(base, '/api/auth/phone', {
    body: { phoneNumber: PHONE, password: PASSWORD, mode: 'auto' },
  });
  assert.equal(created.status, 201, created.json?.message);

  const [a, b] = await Promise.all([
    request(base, '/api/auth/phone', { body: { phoneNumber: PHONE, password: PASSWORD, mode: 'login' } }),
    request(base, '/api/auth/phone', { body: { phoneNumber: PHONE, password: PASSWORD, mode: 'login' } }),
  ]);
  assert.equal(a.status, 200, a.json?.message);
  assert.equal(b.status, 200, b.json?.message);

  const active = [...TOKENS.values()].filter((t) => t.revokedAt === null);
  assert.equal(active.length, 1, 'only one session stays active');
}));
