import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

// HTTP-level tests for the multi-device session policy:
// - one active phone (MOBILE) session; a new phone login replaces it only
// - up to two active web (WEB) sessions; a third web device gets a clear error
// - web and phone sessions do not revoke each other
// Tests use the real Express app and router; only the database and Redis are stubbed.
const USERS = new Map();
const TOKENS = new Map();

function tokenMatches(token, where = {}) {
  if (where.userId && token.userId !== where.userId) return false;
  if (where.platform && token.platform !== where.platform) return false;
  if (where.id && token.id !== where.id) return false;
  if (where.tokenHash && token.tokenHash !== where.tokenHash) return false;
  if (where.revokedAt === null && token.revokedAt !== null) return false;
  if (where.expiresAt?.gt && !(token.expiresAt > where.expiresAt.gt)) return false;
  return true;
}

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
      USERS.set(record.phoneNumber ?? record.email, record);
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
      [...TOKENS.values()].find((t) => tokenMatches(t, where)) ?? null,
    findMany: async ({ where }) =>
      [...TOKENS.values()].filter((t) => tokenMatches(t, where)),
    create: async ({ data }) => {
      const record = { ...data, id: data.id ?? `tok-${TOKENS.size + 1}`, revokedAt: null };
      TOKENS.set(record.tokenHash, record);
      return record;
    },
    updateMany: async ({ where, data }) => {
      let count = 0;
      for (const token of TOKENS.values()) {
        if (tokenMatches(token, where) && data.revokedAt) {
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
const { hashToken: require_hash } = await import('../src/utils/jwt.util.js');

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

function activeTokensFor(userId, platform) {
  return [...TOKENS.values()].filter(
    (t) => t.userId === userId && (!platform || t.platform === platform) && t.revokedAt === null,
  );
}

const PHONE = '09121234567';
const PASSWORD = 'Passw0rd';
const WEB_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0 Safari/537.36';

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

test('a mobile login replaces only the old mobile session and keeps web sessions', withServer(async (base) => {
  USERS.clear();
  TOKENS.clear();

  const web1 = await request(base, '/api/auth/phone', {
    body: { phoneNumber: PHONE, password: PASSWORD, mode: 'auto' },
    headers: { 'User-Agent': WEB_UA },
  });
  assert.equal(web1.status, 201, web1.json?.message);
  const userId = web1.json.data.user.id;

  const web2 = await request(base, '/api/auth/phone', {
    body: { phoneNumber: PHONE, password: PASSWORD, mode: 'login' },
    headers: { 'User-Agent': WEB_UA },
  });
  assert.equal(web2.status, 200, web2.json?.message);

  const mobile1 = await request(base, '/api/v1/auth/phone', {
    body: { phoneNumber: PHONE, password: PASSWORD, mode: 'login' },
  });
  assert.equal(mobile1.status, 200, mobile1.json?.message);

  // Phone login left both web sessions active.
  assert.equal(activeTokensFor(userId, 'WEB').length, 2, 'two web sessions stay active');
  assert.equal(activeTokensFor(userId, 'MOBILE').length, 1, 'one mobile session is active');

  // A second phone login replaces the old phone token only.
  const mobile2 = await request(base, '/api/v1/auth/phone', {
    body: { phoneNumber: PHONE, password: PASSWORD, mode: 'login' },
  });
  assert.equal(mobile2.status, 200, mobile2.json?.message);
  assert.equal(activeTokensFor(userId, 'MOBILE').length, 1, 'only the newest mobile session is active');
  assert.equal(activeTokensFor(userId, 'WEB').length, 2, 'web sessions are not touched by phone login');

  // Old phone refresh token fails, even after the reuse window, and it does
  // not revoke the new phone session or the web sessions.
  const oldRow = [...TOKENS.values()].find((t) => t.tokenHash === require_hash(mobile1.json.data.refreshToken));
  if (oldRow) oldRow.revokedAt = new Date(Date.now() - 60_000);
  const oldRefresh = await request(base, '/api/v1/auth/refresh', {
    body: { refreshToken: mobile1.json.data.refreshToken },
  });
  assert.equal(oldRefresh.status, 401, oldRefresh.json?.message);
  assert.equal(activeTokensFor(userId, 'MOBILE').length, 1, 'old token reuse keeps the new phone session');
  assert.equal(activeTokensFor(userId, 'WEB').length, 2, 'old token reuse keeps the web sessions');

  // Old phone access token fails at once (session-bound access token).
  const oldMe = await request(base, '/api/auth/me', {
    method: 'GET',
    headers: { Authorization: `Bearer ${mobile1.json.data.accessToken}` },
  });
  assert.equal(oldMe.status, 401, oldMe.json?.message);

  // The new phone access token works.
  const newPhoneMe = await request(base, '/api/auth/me', {
    method: 'GET',
    headers: { Authorization: `Bearer ${mobile2.json.data.accessToken}` },
  });
  assert.equal(newPhoneMe.status, 200, newPhoneMe.json?.message);

  // Both web access tokens still work after phone logins.
  for (const web of [web1, web2]) {
    const me = await request(base, '/api/auth/me', {
      method: 'GET',
      headers: { Authorization: `Bearer ${web.json.data.accessToken}` },
    });
    assert.equal(me.status, 200, me.json?.message);
  }

  // Mobile login does not bump the global tokenVersion.
  assert.equal(tokenVersionOf(mobile2.json.data.accessToken), 0);
  assert.equal(USERS.get(PHONE).tokenVersion, 0);
}));

test('web login keeps the phone session and the third web device gets a clear limit error', withServer(async (base) => {
  USERS.clear();
  TOKENS.clear();

  const web1 = await request(base, '/api/auth/phone', {
    body: { phoneNumber: PHONE, password: PASSWORD, mode: 'auto' },
    headers: { 'User-Agent': WEB_UA },
  });
  assert.equal(web1.status, 201, web1.json?.message);
  const userId = web1.json.data.user.id;

  const mobile = await request(base, '/api/v1/auth/phone', {
    body: { phoneNumber: PHONE, password: PASSWORD, mode: 'login' },
  });
  assert.equal(mobile.status, 200, mobile.json?.message);

  const web2 = await request(base, '/api/auth/phone', {
    body: { phoneNumber: PHONE, password: PASSWORD, mode: 'login' },
    headers: { 'User-Agent': WEB_UA },
  });
  assert.equal(web2.status, 200, web2.json?.message);

  // Phone session is still active after two web logins.
  assert.equal(activeTokensFor(userId, 'MOBILE').length, 1, 'phone session survives web logins');
  const phoneMe = await request(base, '/api/auth/me', {
    method: 'GET',
    headers: { Authorization: `Bearer ${mobile.json.data.accessToken}` },
  });
  assert.equal(phoneMe.status, 200, phoneMe.json?.message);

  // Third web login is rejected with a clear message and creates no session.
  const web3 = await request(base, '/api/auth/phone', {
    body: { phoneNumber: PHONE, password: PASSWORD, mode: 'login' },
    headers: { 'User-Agent': WEB_UA },
  });
  assert.equal(web3.status, 403);
  assert.equal(web3.json.code, 'DEVICE_LIMIT_REACHED');
  assert.match(web3.json.message, /حداکثر دو دستگاه/);
  assert.match(web3.json.message, /گوشی/);
  assert.equal(activeTokensFor(userId, 'WEB').length, 2, 'limit rejection creates no session');
  assert.equal(activeTokensFor(userId, 'MOBILE').length, 1, 'limit rejection keeps phone session');

  // Logging out one web session frees a slot.
  const logoutWeb = await request(base, '/api/v1/auth/logout', {
    body: { refreshToken: web1.json.data.refreshToken },
  });
  assert.equal(logoutWeb.status, 200, logoutWeb.json?.message);

  const web3Again = await request(base, '/api/auth/phone', {
    body: { phoneNumber: PHONE, password: PASSWORD, mode: 'login' },
    headers: { 'User-Agent': WEB_UA },
  });
  assert.equal(web3Again.status, 200, web3Again.json?.message);
  assert.equal(activeTokensFor(userId, 'WEB').length, 2, 'new web session fills the free slot');
}));

test('a web login from the same deviceId replaces its own old web session', withServer(async (base) => {
  USERS.clear();
  TOKENS.clear();

  const web1 = await request(base, '/api/auth/phone', {
    body: { phoneNumber: PHONE, password: PASSWORD, mode: 'auto', deviceId: 'pc-1' },
    headers: { 'User-Agent': WEB_UA },
  });
  assert.equal(web1.status, 201, web1.json?.message);
  const userId = web1.json.data.user.id;

  const web2 = await request(base, '/api/auth/phone', {
    body: { phoneNumber: PHONE, password: PASSWORD, mode: 'login', deviceId: 'pc-2' },
    headers: { 'User-Agent': WEB_UA },
  });
  assert.equal(web2.status, 200, web2.json?.message);

  const web1Again = await request(base, '/api/auth/phone', {
    body: { phoneNumber: PHONE, password: PASSWORD, mode: 'login', deviceId: 'pc-1' },
    headers: { 'User-Agent': WEB_UA },
  });
  assert.equal(web1Again.status, 200, web1Again.json?.message);
  assert.equal(activeTokensFor(userId, 'WEB').length, 2, 'same device replaces its own slot');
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

  const userId = first.json.data.user.id;
  const active = [...TOKENS.values()].filter((t) => t.userId === userId && t.revokedAt === null);
  assert.equal(active.length, 1, 'previous session stays active after a wrong password');
  assert.equal(USERS.get(PHONE).tokenVersion, 0);

  const meWithFirst = await request(base, '/api/auth/me', {
    method: 'GET',
    headers: { Authorization: `Bearer ${first.json.data.accessToken}` },
  });
  assert.equal(meWithFirst.status, 200, meWithFirst.json?.message);

  const unknown = await request(base, '/api/auth/phone', {
    body: { phoneNumber: '09120000000', password: 'WrongPass1', mode: 'login' },
  });
  assert.equal(unknown.status, 401);
  assert.equal(unknown.json?.message, wrongPassword.json?.message);
}));

test('email login allows two web sessions and rejects the third', withServer(async (base) => {
  USERS.clear();
  TOKENS.clear();
  const email = 'email-user@example.com';

  const registered = await request(base, '/api/auth/register', {
    body: { email, password: PASSWORD, fullName: 'Email User' },
  });
  assert.equal(registered.status, 201, registered.json?.message);

  const first = await request(base, '/api/auth/login', {
    body: { email, password: PASSWORD },
    headers: { 'User-Agent': WEB_UA },
  });
  assert.equal(first.status, 200, first.json?.message);
  const userId = first.json.data.user.id;

  const second = await request(base, '/api/auth/login', {
    body: { email, password: PASSWORD },
    headers: { 'User-Agent': WEB_UA },
  });
  assert.equal(second.status, 200, second.json?.message);
  assert.equal(activeTokensFor(userId, 'WEB').length, 2, 'two web sessions are allowed');

  const third = await request(base, '/api/auth/login', {
    body: { email, password: PASSWORD },
    headers: { 'User-Agent': WEB_UA },
  });
  assert.equal(third.status, 403);
  assert.equal(third.json.code, 'DEVICE_LIMIT_REACHED');

  const oldMe = await request(base, '/api/auth/me', {
    method: 'GET',
    headers: { Authorization: `Bearer ${first.json.data.token}` },
  });
  assert.equal(oldMe.status, 200, 'first web session is still valid');
}));

test('two concurrent web logins both succeed and leave two active web sessions', withServer(async (base) => {
  USERS.clear();
  TOKENS.clear();

  // Create the account from the phone app so no web session exists yet.
  const created = await request(base, '/api/v1/auth/phone', {
    body: { phoneNumber: PHONE, password: PASSWORD, mode: 'auto' },
  });
  assert.equal(created.status, 201, created.json?.message);

  const [a, b] = await Promise.all([
    request(base, '/api/auth/phone', { body: { phoneNumber: PHONE, password: PASSWORD, mode: 'login' } }),
    request(base, '/api/auth/phone', { body: { phoneNumber: PHONE, password: PASSWORD, mode: 'login' } }),
  ]);
  assert.equal(a.status, 200, a.json?.message);
  assert.equal(b.status, 200, b.json?.message);

  const userId = created.json.data.user.id;
  assert.equal(activeTokensFor(userId, 'MOBILE').length, 1, 'phone session stays active');
  assert.equal(activeTokensFor(userId, 'WEB').length, 2, 'two concurrent web logins use the two slots');
}));
