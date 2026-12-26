import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';

// Real PostgreSQL tests for the "last login wins" policy. Only Redis is
// stubbed, so the database transactions, row lock and unique active-session
// index are exercised for real. Set REQUIRE_PG_TESTS=1 to fail (not skip) when
// the test database is unreachable.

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
const { mock } = await import('node:test');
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
const { default: prisma } = await import('../src/config/database.js');
const { hashToken } = await import('../src/utils/jwt.util.js');

const createdUserIds = [];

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

function uniquePhone() {
  const n = Math.floor(Math.random() * 1e9).toString().padStart(9, '0');
  return `09${n}`;
}

let dbReady = false;
before(async () => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbReady = true;
  } catch (error) {
    dbReady = false;
    if (process.env.REQUIRE_PG_TESTS === '1') {
      throw new Error(`PostgreSQL test database is not reachable: ${error.message}`);
    }
  }
});

after(async () => {
  if (dbReady && createdUserIds.length) {
    try {
      await prisma.adminLog.deleteMany({ where: { adminId: { in: createdUserIds } } });
      await prisma.refreshToken.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    } catch { /* best effort */ }
  }
  await prisma.$disconnect();
});

describe('last login wins on real PostgreSQL', () => {
  it('two concurrent logins both succeed, one session is active, the older tokens fail', withServer(async (base) => {
    if (!dbReady) return;
    const phone = uniquePhone();
    const password = 'Passw0rd';
    const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0 Safari/537.36';

    const created = await request(base, '/api/auth/phone', {
      body: { phoneNumber: phone, password, mode: 'auto' },
      headers: { 'User-Agent': ua },
    });
    assert.equal(created.status, 201, created.json?.message);
    const userId = created.json.data.user.id;
    createdUserIds.push(userId);

    const [a, b] = await Promise.all([
      request(base, '/api/auth/phone', {
        body: { phoneNumber: phone, password, mode: 'login' },
        headers: { 'User-Agent': ua },
      }),
      request(base, '/api/auth/phone', {
        body: { phoneNumber: phone, password, mode: 'login' },
        headers: { 'User-Agent': ua },
      }),
    ]);
    assert.equal(a.status, 200, a.json?.message);
    assert.equal(b.status, 200, b.json?.message);
    assert.ok(a.json.data.refreshToken && b.json.data.refreshToken);

    // Both sessions plus the session from account creation exist, but exactly
    // one refresh token is active.
    const rows = await prisma.refreshToken.findMany({ where: { userId } });
    const active = rows.filter((r) => r.revokedAt === null);
    assert.equal(rows.length, 3, 'all session rows are kept');
    assert.equal(active.length, 1, 'exactly one active session remains');

    const user = await prisma.user.findUnique({ where: { id: userId } });
    const activeRow = active[0];
    // The active row is the later commit: it matches the user's current version.
    assert.equal(activeRow.tokenVersion, user.tokenVersion);

    const latest = hashToken(b.json.data.refreshToken) === activeRow.tokenHash ? b : a;
    const older = latest === a ? b : a;
    const olderRow = rows.find((r) => r.tokenHash === hashToken(older.json.data.refreshToken));
    assert.ok(olderRow.revokedAt instanceof Date, 'older refresh token is revoked');
    assert.ok(olderRow.tokenVersion < user.tokenVersion, 'older session has an older version');

    // Older refresh token is rejected with 401.
    const oldRefresh = await request(base, '/api/v1/auth/refresh', {
      body: { refreshToken: older.json.data.refreshToken },
    });
    assert.equal(oldRefresh.status, 401, oldRefresh.json?.message);

    // Older access token is rejected by the auth middleware with 401.
    const oldMe = await request(base, '/api/auth/me', {
      method: 'GET',
      headers: { Authorization: `Bearer ${older.json.data.accessToken}` },
    });
    assert.equal(oldMe.status, 401, oldMe.json?.message);

    // Newer access token still works.
    const newMe = await request(base, '/api/auth/me', {
      method: 'GET',
      headers: { Authorization: `Bearer ${latest.json.data.accessToken}` },
    });
    assert.equal(newMe.status, 200, newMe.json?.message);
  }));

  it('a wrong password after a successful login creates no session and keeps the old one', withServer(async (base) => {
    if (!dbReady) return;
    const phone = uniquePhone();
    const password = 'Passw0rd';

    const first = await request(base, '/api/auth/phone', {
      body: { phoneNumber: phone, password, mode: 'auto' },
    });
    assert.equal(first.status, 201, first.json?.message);
    const userId = first.json.data.user.id;
    createdUserIds.push(userId);
    const versionBefore = (await prisma.user.findUnique({ where: { id: userId } })).tokenVersion;

    const wrong = await request(base, '/api/auth/phone', {
      body: { phoneNumber: phone, password: 'WrongPass1', mode: 'login' },
    });
    assert.equal(wrong.status, 401);

    const rows = await prisma.refreshToken.findMany({ where: { userId } });
    assert.equal(rows.length, 1, 'no new refresh token was created');
    assert.equal(rows[0].revokedAt, null, 'the existing session is untouched');
    const user = await prisma.user.findUnique({ where: { id: userId } });
    assert.equal(user.tokenVersion, versionBefore, 'tokenVersion is unchanged');

    const me = await request(base, '/api/auth/me', {
      method: 'GET',
      headers: { Authorization: `Bearer ${first.json.data.accessToken}` },
    });
    assert.equal(me.status, 200, me.json?.message);
    const refresh = await request(base, '/api/v1/auth/refresh', {
      body: { refreshToken: first.json.data.refreshToken },
    });
    assert.equal(refresh.status, 200, refresh.json?.message);
  }));

  it('email login goes through the shared createSession path', withServer(async (base) => {
    if (!dbReady) return;
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const email = `pg-email-${suffix}@example.com`;
    const password = 'Passw0rd';

    const registered = await request(base, '/api/auth/register', {
      body: { email, password, fullName: 'PG Email User' },
    });
    assert.equal(registered.status, 201, registered.json?.message);

    const first = await request(base, '/api/v1/auth/login', { body: { email, password } });
    assert.equal(first.status, 200, first.json?.message);
    const userId = first.json.data.user.id;
    createdUserIds.push(userId);

    const second = await request(base, '/api/v1/auth/login', { body: { email, password } });
    assert.equal(second.status, 200, second.json?.message);

    const active = await prisma.refreshToken.count({ where: { userId, revokedAt: null } });
    assert.equal(active, 1, 'only the newest email session is active');

    const oldRefresh = await request(base, '/api/v1/auth/refresh', {
      body: { refreshToken: first.json.data.refreshToken },
    });
    assert.equal(oldRefresh.status, 401, oldRefresh.json?.message);

    const oldMe = await request(base, '/api/auth/me', {
      method: 'GET',
      headers: { Authorization: `Bearer ${first.json.data.accessToken}` },
    });
    assert.equal(oldMe.status, 401, oldMe.json?.message);
  }));

  it('logout of an old session does not revoke the newer session on the same platform', withServer(async (base) => {
    if (!dbReady) return;
    const phone = uniquePhone();
    const password = 'Passw0rd';

    const first = await request(base, '/api/auth/phone', {
      body: { phoneNumber: phone, password, mode: 'auto' },
    });
    assert.equal(first.status, 201, first.json?.message);
    const userId = first.json.data.user.id;
    createdUserIds.push(userId);

    const second = await request(base, '/api/auth/phone', {
      body: { phoneNumber: phone, password, mode: 'login' },
    });
    assert.equal(second.status, 200, second.json?.message);

    // The old session signs out with its own (already revoked) token.
    const oldLogout = await request(base, '/api/v1/auth/logout', {
      body: { refreshToken: first.json.data.refreshToken },
    });
    assert.equal(oldLogout.status, 200, oldLogout.json?.message);

    const active = await prisma.refreshToken.count({ where: { userId, revokedAt: null } });
    assert.equal(active, 1, 'the new session survives the old logout');
    const newRefresh = await request(base, '/api/v1/auth/refresh', {
      body: { refreshToken: second.json.data.refreshToken },
    });
    assert.equal(newRefresh.status, 200, newRefresh.json?.message);

    // Logout of the current session does revoke only that token.
    const currentLogout = await request(base, '/api/v1/auth/logout', {
      body: { refreshToken: newRefresh.json.data.refreshToken },
    });
    assert.equal(currentLogout.status, 200, currentLogout.json?.message);
    const activeAfter = await prisma.refreshToken.count({ where: { userId, revokedAt: null } });
    assert.equal(activeAfter, 0, 'the current session is revoked on its own logout');
  }));

  it('refresh rejects a token whose tokenVersion differs even when revokedAt is null', withServer(async (base) => {
    if (!dbReady) return;
    const phone = uniquePhone();
    const password = 'Passw0rd';

    const created = await request(base, '/api/auth/phone', {
      body: { phoneNumber: phone, password, mode: 'auto' },
    });
    assert.equal(created.status, 201, created.json?.message);
    const userId = created.json.data.user.id;
    createdUserIds.push(userId);

    // Simulate a missed revoke: bump tokenVersion without touching the token.
    await prisma.user.update({ where: { id: userId }, data: { tokenVersion: { increment: 1 } } });

    const refreshed = await request(base, '/api/v1/auth/refresh', {
      body: { refreshToken: created.json.data.refreshToken },
    });
    assert.equal(refreshed.status, 401, refreshed.json?.message);

    const row = await prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(created.json.data.refreshToken) },
    });
    assert.ok(row.revokedAt instanceof Date, 'the mismatched token is revoked');
  }));
});
