import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword } from '../src/utils/hash.util.js';

// HTTP-level check of the web phone route: the real Express app and router are
// used, only the database is replaced by a stub.
const USERS = new Map();
const TOKENS = new Map();

const prismaStub = {
  adminLog: {
    create: async () => ({}),
  },
  user: {
    findUnique: async ({ where }) => {
      if (where.email) return [...USERS.values()].find((u) => u.email === where.email) ?? null;
      if (where.phoneNumber) return USERS.get(where.phoneNumber) ?? null;
      return null;
    },
    create: async ({ data }) => {
      for (const existing of USERS.values()) {
        if (existing.phoneNumber === data.phoneNumber || existing.phoneHash === data.phoneHash) {
          const err = new Error('duplicate');
          err.code = 'P2002';
          throw err;
        }
      }
      const record = {
        id: `user-${USERS.size + 1}`,
        email: data.email ?? null,
        phoneNumber: data.phoneNumber ?? null,
        phoneHash: data.phoneHash ?? null,
        password: data.password,
        name: data.name,
        role: data.role ?? 'USER',
        isActive: true,
        tokenVersion: 0,
        failedLoginCount: 0,
        lockedUntil: null,
        jobRole: null,
        province: null,
        createdAt: new Date(),
      };
      USERS.set(record.phoneNumber, record);
      return record;
    },
    update: async ({ where, data }) => {
      const target = [...USERS.values()].find((u) => u.id === where.id);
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
      [...TOKENS.values()].find((t) =>
        (where.tokenHash ? t.tokenHash === where.tokenHash : true) &&
        (where.id ? t.id === where.id : true),
      ) ?? null,
    findMany: async ({ where = {} } = {}) => [...TOKENS.values()].filter((t) =>
      (!where.userId || t.userId === where.userId) &&
      (!where.platform || t.platform === where.platform) &&
      (where.revokedAt === null ? t.revokedAt === null : true) &&
      (where.expiresAt?.gt ? t.expiresAt > where.expiresAt.gt : true),
    ),
    create: async ({ data }) => {
      const record = { id: data.id ?? `tok-${TOKENS.size + 1}`, ...data, revokedAt: null };
      TOKENS.set(record.tokenHash, record);
      return record;
    },
    updateMany: async ({ where, data }) => {
      let count = 0;
      for (const token of TOKENS.values()) {
        const match =
          (!where.userId || token.userId === where.userId) &&
          (!where.platform || token.platform === where.platform) &&
          (!where.id || token.id === where.id) &&
          (where.revokedAt === null ? token.revokedAt === null : true);
        if (match && data.revokedAt) {
          token.revokedAt = data.revokedAt;
          count += 1;
        }
      }
      return { count };
    },
  },
  subscription: {
    findFirst: async () => null,
  },
  $transaction: async (ops) => {
    if (typeof ops === 'function') return ops(prismaStub);
    const results = [];
    for (const op of ops) results.push(await op);
    return results;
  },
};

import { mock } from 'node:test';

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

mock.module('../src/config/database.js', {
  defaultExport: prismaStub,
  namedExports: { prisma: prismaStub },
});

const { default: app } = await import('../src/app.js');

function withServer(fn) {
  return async () => {
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    try {
      await fn(`http://127.0.0.1:${server.address().port}`);
    } finally {
      await new Promise((resolve) => {
        server.close(resolve);
        // fetch keeps keep-alive sockets open; close them so the test process
        // can exit without waiting for the idle timeout.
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
  try {
    json = JSON.parse(text);
  } catch {
    // keep the raw text on failure
  }
  return { status: response.status, json, setCookie: response.headers.getSetCookie?.() ?? [] };
}

test('POST /api/auth/phone creates a phone account and returns a session with an httpOnly cookie', withServer(async (base) => {
  USERS.clear();
  TOKENS.clear();

  const res = await request(base, '/api/auth/phone', {
    body: { phoneNumber: '09121234567', password: 'Passw0rd', fullName: 'Ali Rezaei', mode: 'auto' },
  });

  assert.equal(res.status, 201, res.json?.message);
  assert.ok(res.json.data.accessToken, 'access token returned');
  assert.ok(res.json.data.refreshToken, 'refresh token returned');
  assert.equal(res.json.data.user.phoneNumber, '09121234567');
  assert.equal(res.json.data.user.email, null, 'phone account has no email');
  assert.equal(res.json.data.user.password, undefined, 'password never returned');

  const cookies = res.setCookie.join('; ');
  assert.match(cookies, /refreshToken=/, 'refresh cookie set');
  assert.match(cookies, /HttpOnly/i, 'refresh cookie is httpOnly');
}));

test('POST /api/auth/phone/register rejects a duplicate phone number', withServer(async (base) => {
  USERS.clear();
  TOKENS.clear();

  const created = await request(base, '/api/auth/phone/register', {
    body: { phoneNumber: '+989121234567', password: 'Passw0rd' },
  });
  assert.equal(created.status, 201, created.json?.message);

  const again = await request(base, '/api/auth/phone/register', {
    body: { phoneNumber: '09121234567', password: 'Passw0rd' },
  });
  assert.equal(again.status, 409, 'duplicate number rejected');
  assert.equal(USERS.size, 1, 'no second account created');
}));

test('POST /api/auth/phone rejects a wrong password and a non-phone identifier', withServer(async (base) => {
  USERS.clear();
  TOKENS.clear();

  const created = await request(base, '/api/auth/phone/register', {
    body: { phoneNumber: '09121234567', password: 'Passw0rd' },
  });
  assert.equal(created.status, 201, created.json?.message);

  const wrong = await request(base, '/api/auth/phone', {
    body: { phoneNumber: '09121234567', password: 'WrongPass1' },
  });
  assert.equal(wrong.status, 401, wrong.json?.message);
  assert.equal(wrong.json?.success, false, 'error envelope');

  const badNumber = await request(base, '/api/auth/phone', {
    body: { phoneNumber: '12345', password: 'Passw0rd' },
  });
  assert.equal(badNumber.status, 400, badNumber.json?.message);

  const noIdentifier = await request(base, '/api/auth/phone', { body: { password: 'Passw0rd' } });
  assert.equal(noIdentifier.status, 400);
}));

test('mode login refuses an unknown number instead of creating one', withServer(async (base) => {
  USERS.clear();
  TOKENS.clear();

  const res = await request(base, '/api/auth/phone', {
    body: { phoneNumber: '09121234567', password: 'Passw0rd', mode: 'login' },
  });
  assert.equal(res.status, 401, res.json?.message);
}));

test('legacy /api/auth/login still works for an email-only account', withServer(async (base) => {
  USERS.clear();
  TOKENS.clear();

  await prismaStub.user.create({
    data: {
      email: 'legacy@example.com',
      phoneNumber: null,
      password: await hashPassword('OldPass123'),
      name: 'Old User',
      role: 'USER',
    },
  });

  const okLogin = await request(base, '/api/auth/login', {
    body: { email: 'legacy@example.com', password: 'OldPass123' },
  });
  assert.equal(okLogin.status, 200, okLogin.json?.message);
  assert.ok(okLogin.json.data.token, 'access token returned');
  assert.equal(okLogin.json.data.user.email, 'legacy@example.com');
  assert.equal(okLogin.json.data.user.phoneNumber, null);

  const wrongPassword = await request(base, '/api/auth/login', {
    body: { email: 'legacy@example.com', password: 'BadPass1' },
  });
  assert.equal(wrongPassword.status, 401);

  // A phone number is not an email, so the legacy email route must not accept it.
  const phoneAsEmail = await request(base, '/api/auth/login', {
    body: { email: '09121234567', password: 'Passw0rd' },
  });
  assert.equal(phoneAsEmail.status, 400);
}));
