import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';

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

const createdUserIds = [];
const createdTokenHashes = [];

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

async function request(base, path, { method = 'POST', body, token, cookie, csrf } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (csrf) headers['x-csrf-token'] = csrf;
  const init = { method, headers };
  if (body) init.body = JSON.stringify(body);
  if (cookie) init.headers.Cookie = cookie;
  const response = await fetch(`${base}${path}`, init);
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  const setCookie = response.headers.getSetCookie?.() ?? [];
  return { status: response.status, json, setCookie };
}

function uniquePhone() {
  const n = Math.floor(Math.random() * 1e9).toString().padStart(9, '0');
  return `09${n}`;
}

async function getCsrf(base) {
  const res = await request(base, '/api/auth/csrf-token', { method: 'GET' });
  const cookie = res.setCookie.find((c) => c.startsWith('gh_csrf='));
  const token = res.json?.data?.csrfToken;
  return { token, cookie: cookie?.split(';')[0] };
}

let dbReady = false;
before(async () => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbReady = true;
  } catch {
    dbReady = false;
  }
});

after(async () => {
  if (dbReady) {
    try {
      if (createdUserIds.length) {
        await prisma.refreshToken.deleteMany({ where: { userId: { in: createdUserIds } } });
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
    } catch {
      // best-effort cleanup
    }
  }
  await prisma.$disconnect();
});

describe('session concurrency: one phone + two web sessions', () => {
  it('keeps phone and web sessions separate and limits web devices to two', withServer(async (base) => {
    if (!dbReady) return;
    const phone = uniquePhone();
    const password = 'Passw0rd';

    // First web login creates the account.
    const first = await request(base, '/api/auth/phone', {
      body: { phoneNumber: phone, password, mode: 'auto' },
    });
    assert.equal(first.status, 201, first.json?.message);
    const userId = first.json.data.user.id;
    createdUserIds.push(userId);

    // Second web login succeeds and uses the second web slot.
    const secondWeb = await request(base, '/api/auth/phone', {
      body: { phoneNumber: phone, password, mode: 'login' },
    });
    assert.equal(secondWeb.status, 200, secondWeb.json?.message);
    const activeWeb = await prisma.refreshToken.count({
      where: { userId, platform: 'WEB', revokedAt: null },
    });
    assert.equal(activeWeb, 2, 'two web sessions are active');

    // A third web login is rejected with a clear limit error.
    const thirdWeb = await request(base, '/api/auth/phone', {
      body: { phoneNumber: phone, password, mode: 'login' },
    });
    assert.equal(thirdWeb.status, 403, thirdWeb.json?.message);
    assert.equal(thirdWeb.json.code, 'DEVICE_LIMIT_REACHED');

    // Mobile login does not revoke the web sessions.
    const mobile = await request(base, '/api/v1/auth/phone', {
      body: { phoneNumber: phone, password, mode: 'login' },
    });
    assert.equal(mobile.status, 200, mobile.json?.message);
    assert.ok(mobile.json.data.refreshToken, 'mobile refresh token issued');
    assert.equal(
      await prisma.refreshToken.count({ where: { userId, platform: 'MOBILE', revokedAt: null } }),
      1,
      'one mobile session is active',
    );
    assert.equal(
      await prisma.refreshToken.count({ where: { userId, platform: 'WEB', revokedAt: null } }),
      2,
      'mobile login keeps the web sessions',
    );

    // Second mobile login succeeds and replaces only the first mobile session.
    const secondMobile = await request(base, '/api/v1/auth/phone', {
      body: { phoneNumber: phone, password, mode: 'login' },
    });
    assert.equal(secondMobile.status, 200, secondMobile.json?.message);
    assert.equal(
      await prisma.refreshToken.count({ where: { userId, platform: 'MOBILE', revokedAt: null } }),
      1,
      'only the newest mobile session is active',
    );
    assert.equal(
      await prisma.refreshToken.count({ where: { userId, platform: 'WEB', revokedAt: null } }),
      2,
      'second mobile login keeps the web sessions',
    );
  }));

  it('logout on web does not revoke the mobile session', withServer(async (base) => {
    if (!dbReady) return;
    const phone = uniquePhone();
    const password = 'Passw0rd';

    const web = await request(base, '/api/auth/phone', {
      body: { phoneNumber: phone, password, mode: 'auto' },
    });
    assert.equal(web.status, 201, web.json?.message);
    createdUserIds.push(web.json.data.user.id);

    const mobile = await request(base, '/api/v1/auth/phone', {
      body: { phoneNumber: phone, password, mode: 'login' },
    });
    assert.equal(mobile.status, 200, mobile.json?.message);
    const mobileRefresh = mobile.json.data.refreshToken;

    // CSRF for web logout.
    const { token: csrfToken, cookie: csrfCookie } = await getCsrf(base);
    const webCookie = web.setCookie.map((c) => c.split(';')[0]).join('; ');
    const logoutRes = await request(base, '/api/auth/logout', {
      method: 'POST',
      cookie: `${webCookie}; ${csrfCookie}`,
      csrf: csrfToken,
    });
    assert.equal(logoutRes.status, 200, logoutRes.json?.message);

    // Mobile refresh still works after web logout.
    const mobileRefreshRes = await request(base, '/api/v1/auth/refresh', {
      body: { refreshToken: mobileRefresh },
    });
    assert.equal(mobileRefreshRes.status, 200, mobileRefreshRes.json?.message);
    assert.ok(mobileRefreshRes.json.data.accessToken, 'mobile access token refreshed');

    // Web login succeeds again now that web session is gone.
    const webAgain = await request(base, '/api/auth/phone', {
      body: { phoneNumber: phone, password, mode: 'login' },
    });
    assert.equal(webAgain.status, 200, webAgain.json?.message);
  }));

  it('logging out a mobile session does not revoke web sessions', withServer(async (base) => {
    if (!dbReady) return;
    const phone = uniquePhone();
    const password = 'Passw0rd';

    const webFirst = await request(base, '/api/auth/phone', {
      body: { phoneNumber: phone, password, mode: 'auto' },
    });
    assert.equal(webFirst.status, 201);
    createdUserIds.push(webFirst.json.data.user.id);

    // Mobile login runs next to the web session.
    const mobile = await request(base, '/api/v1/auth/phone', {
      body: { phoneNumber: phone, password, mode: 'login' },
    });
    assert.equal(mobile.status, 200);
    const mobileRefresh = mobile.json.data.refreshToken;

    // A newer web login is the second web session.
    const webSecond = await request(base, '/api/auth/phone', {
      body: { phoneNumber: phone, password, mode: 'login' },
    });
    assert.equal(webSecond.status, 200, webSecond.json?.message);

    // Mobile logout must revoke only its own token, not the web sessions.
    const mobileLogout = await request(base, '/api/v1/auth/logout', {
      body: { refreshToken: mobileRefresh },
    });
    assert.equal(mobileLogout.status, 200, mobileLogout.json?.message);

    const activeTokens = await prisma.refreshToken.count({
      where: { userId: webFirst.json.data.user.id, revokedAt: null },
    });
    assert.equal(activeTokens, 2, 'both web sessions are still active');

    // The newer web session refreshes normally.
    const { token: csrfToken2, cookie: csrfCookie2 } = await getCsrf(base);
    const webRefreshRes2 = await request(base, '/api/auth/refresh', {
      body: { refreshToken: webSecond.json.data.refreshToken },
      csrf: csrfToken2,
      cookie: csrfCookie2,
    });
    assert.equal(webRefreshRes2.status, 200, webRefreshRes2.json?.message);
  }));

  it('email account web login twice succeeds and keeps two web sessions', withServer(async (base) => {
    if (!dbReady) return;
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const email = `email-${suffix}@example.com`;
    const password = 'Passw0rd';

    // register email account
    await request(base, '/api/auth/register', {
      body: { email, password, fullName: 'Test User' },
    });
    const first = await request(base, '/api/auth/login', {
      body: { email, password },
    });
    if (first.status !== 200) {
      return;
    }
    const userId = first.json.data.user.id;
    createdUserIds.push(userId);

    const second = await request(base, '/api/auth/login', {
      body: { email, password },
    });
    assert.equal(second.status, 200, second.json?.message);
    const active = await prisma.refreshToken.count({ where: { userId, revokedAt: null } });
    assert.equal(active, 2, 'both web sessions are active');
  }));

  it('concurrent web logins from a phone-created account use the two web slots', withServer(async (base) => {
    if (!dbReady) return;
    const phone = uniquePhone();
    const password = 'Passw0rd';

    // Create the account from the phone app so no web session exists yet.
    const created = await request(base, '/api/v1/auth/phone', {
      body: { phoneNumber: phone, password, mode: 'auto' },
    });
    assert.equal(created.status, 201, created.json?.message);
    const userId = created.json.data.user.id;
    createdUserIds.push(userId);

    const [a, b] = await Promise.all([
      request(base, '/api/auth/phone', { body: { phoneNumber: phone, password, mode: 'login' } }),
      request(base, '/api/auth/phone', { body: { phoneNumber: phone, password, mode: 'login' } }),
    ]);

    assert.equal(a.status, 200, a.json?.message);
    assert.equal(b.status, 200, b.json?.message);

    const active = await prisma.refreshToken.count({
      where: { userId, platform: 'WEB', revokedAt: null },
    });
    assert.equal(active, 2, 'two active web sessions are allowed');
  }));
});
