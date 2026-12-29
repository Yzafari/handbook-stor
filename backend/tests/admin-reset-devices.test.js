import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';

// Real PostgreSQL tests for:
//  1) POST /api/admin/users/:id/reset  (admin account refresh)
//  2) GET  /api/admin/users/:id/devices (device/session history for admins)
// Only Redis is stubbed.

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
const { hashPassword } = await import('../src/utils/hash.util.js');
const { signAccessToken, hashToken } = await import('../src/utils/jwt.util.js');

const createdUserIds = [];

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1';
const WINDOWS_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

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

async function seedRoleUser(role, tag) {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const user = await prisma.user.create({
    data: {
      email: `${tag}-${suffix}@example.com`,
      password: await hashPassword('Passw0rd'),
      name: `${tag} user`,
      role,
      isActive: true,
    },
  });
  createdUserIds.push(user.id);
  const token = signAccessToken({
    sub: user.id,
    role: user.role,
    jobRole: null,
    tokenVersion: user.tokenVersion ?? 0,
  });
  return { user, token };
}

function bearer(token) {
  return { Authorization: `Bearer ${token}` };
}

let dbReady = false;
let admin;
let superAdmin;
let normalUser;

before(async () => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbReady = true;
  } catch (error) {
    dbReady = false;
    if (process.env.REQUIRE_PG_TESTS === '1') {
      throw new Error(`PostgreSQL test database is not reachable: ${error.message}`);
    }
    return;
  }
  admin = await seedRoleUser('ADMIN', 'admin');
  superAdmin = await seedRoleUser('SUPER_ADMIN', 'super');
  normalUser = await seedRoleUser('USER', 'normal');
});

after(async () => {
  if (dbReady) {
    try {
      if (createdUserIds.length) {
        await prisma.adminLog.deleteMany({ where: { adminId: { in: createdUserIds } } });
        await prisma.refreshToken.deleteMany({ where: { userId: { in: createdUserIds } } });
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
    } catch { /* best effort cleanup */ }
  }
  await prisma.$disconnect();
});

describe('admin account reset', () => {
  it('a normal user cannot reset an account (403) and anonymous gets 401', withServer(async (base) => {
    if (!dbReady) return;
    const target = await request(base, '/api/auth/phone', {
      body: { phoneNumber: uniquePhone(), password: 'Passw0rd', mode: 'auto' },
    });
    assert.equal(target.status, 201, target.json?.message);
    const targetId = target.json.data.user.id;
    createdUserIds.push(targetId);

    const asUser = await request(base, `/api/admin/users/${targetId}/reset`, {
      method: 'POST',
      headers: bearer(normalUser.token),
    });
    assert.equal(asUser.status, 403, asUser.json?.message);

    const anonymous = await request(base, `/api/admin/users/${targetId}/reset`, { method: 'POST' });
    assert.equal(anonymous.status, 401, anonymous.json?.message);
  }));

  it('an admin can reset a user: old tokens fail, old password fails, the phone registers again, audit is logged', withServer(async (base) => {
    if (!dbReady) return;
    const phone = uniquePhone();
    const password = 'Passw0rd';
    const created = await request(base, '/api/auth/phone', {
      body: { phoneNumber: phone, password, mode: 'auto' },
      headers: { 'User-Agent': IPHONE_UA },
    });
    assert.equal(created.status, 201, created.json?.message);
    const oldUserId = created.json.data.user.id;
    createdUserIds.push(oldUserId);
    const oldAccess = created.json.data.accessToken;
    const oldRefresh = created.json.data.refreshToken;

    const reset = await request(base, `/api/admin/users/${oldUserId}/reset`, {
      method: 'POST',
      headers: bearer(admin.token),
    });
    assert.equal(reset.status, 200, reset.json?.message);
    assert.equal(reset.json.data.reset, true);

    // Audit log records the admin, the target and the time.
    const log = await prisma.adminLog.findFirst({
      where: { adminId: admin.user.id, action: 'ADMIN_USER_RESET' },
      orderBy: { createdAt: 'desc' },
    });
    assert.ok(log, 'audit log row exists');
    assert.ok(log.createdAt instanceof Date);
    const details = JSON.parse(log.details);
    assert.equal(details.entity, 'User');
    assert.equal(details.entityId, oldUserId);
    assert.equal(details.metadata.targetUserId, oldUserId);

    // Old access and refresh tokens are rejected with 401.
    const oldMe = await request(base, '/api/auth/me', {
      method: 'GET',
      headers: bearer(oldAccess),
    });
    assert.equal(oldMe.status, 401, oldMe.json?.message);
    const oldRefreshRes = await request(base, '/api/v1/auth/refresh', {
      body: { refreshToken: oldRefresh },
    });
    assert.equal(oldRefreshRes.status, 401, oldRefreshRes.json?.message);

    // Old password no longer logs in.
    const oldLogin = await request(base, '/api/auth/phone', {
      body: { phoneNumber: phone, password, mode: 'login' },
    });
    assert.equal(oldLogin.status, 401, oldLogin.json?.message);

    // The same phone number registers again like a new account.
    const again = await request(base, '/api/auth/phone', {
      body: { phoneNumber: phone, password: 'NewPassw0rd', mode: 'auto' },
    });
    assert.equal(again.status, 201, again.json?.message);
    assert.notEqual(again.json.data.user.id, oldUserId);
    createdUserIds.push(again.json.data.user.id);
  }));

  it('a super admin can reset a user', withServer(async (base) => {
    if (!dbReady) return;
    const phone = uniquePhone();
    const password = 'Passw0rd';
    const created = await request(base, '/api/auth/phone', {
      body: { phoneNumber: phone, password, mode: 'auto' },
    });
    assert.equal(created.status, 201, created.json?.message);
    const userId = created.json.data.user.id;
    createdUserIds.push(userId);

    const reset = await request(base, `/api/admin/users/${userId}/reset`, {
      method: 'POST',
      headers: bearer(superAdmin.token),
    });
    assert.equal(reset.status, 200, reset.json?.message);

    const oldLogin = await request(base, '/api/auth/phone', {
      body: { phoneNumber: phone, password, mode: 'login' },
    });
    assert.equal(oldLogin.status, 401, oldLogin.json?.message);

    const again = await request(base, '/api/auth/phone', {
      body: { phoneNumber: phone, password, mode: 'auto' },
    });
    assert.equal(again.status, 201, again.json?.message);
    createdUserIds.push(again.json.data.user.id);
  }));

  it('returns 404 for an unknown user and blocks admin resetting a super admin', withServer(async (base) => {
    if (!dbReady) return;
    const missing = await request(base, '/api/admin/users/does-not-exist/reset', {
      method: 'POST',
      headers: bearer(admin.token),
    });
    assert.equal(missing.status, 404, missing.json?.message);

    const forbidden = await request(base, `/api/admin/users/${superAdmin.user.id}/reset`, {
      method: 'POST',
      headers: bearer(admin.token),
    });
    assert.equal(forbidden.status, 403, forbidden.json?.message);
  }));
});

describe('admin device/session view', () => {
  it('stores device info on login and refresh, and admin/super admin see the history', withServer(async (base) => {
    if (!dbReady) return;
    const phone = uniquePhone();
    const password = 'Passw0rd';

    // Login 1: iPhone.
    const first = await request(base, '/api/auth/phone', {
      body: { phoneNumber: phone, password, mode: 'auto', deviceId: 'device-iphone-1' },
      headers: { 'User-Agent': IPHONE_UA },
    });
    assert.equal(first.status, 201, first.json?.message);
    const userId = first.json.data.user.id;
    createdUserIds.push(userId);
    const firstRefresh = first.json.data.refreshToken;

    const firstRow = await prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(firstRefresh) },
    });
    assert.equal(firstRow.deviceId, 'device-iphone-1');
    assert.equal(firstRow.deviceModel, 'iPhone');
    assert.equal(firstRow.deviceType, 'mobile');
    assert.equal(firstRow.os, 'iOS 17.2');
    assert.match(firstRow.browser, /^Safari /);
    assert.ok(firstRow.ip, 'IP is stored');
    assert.match(firstRow.userAgent, /iPhone/);
    assert.ok(firstRow.lastActivityAt instanceof Date);

    // Login 2: Windows. The phone and web sessions stay active together.
    const second = await request(base, '/api/auth/phone', {
      body: { phoneNumber: phone, password, mode: 'login', deviceId: 'device-win-1' },
      headers: { 'User-Agent': WINDOWS_UA },
    });
    assert.equal(second.status, 200, second.json?.message);

    // Admin sees the full history (active + revoked).
    const list = await request(base, `/api/admin/users/${userId}/devices`, {
      method: 'GET',
      headers: bearer(admin.token),
    });
    assert.equal(list.status, 200, list.json?.message);
    assert.equal(list.json.meta.total, 2);
    assert.equal(list.json.meta.page, 1);
    assert.equal(list.json.meta.totalPages, 1);
    assert.equal(list.json.data.length, 2);

    const desktop = list.json.data.find((d) => d.deviceId === 'device-win-1');
    assert.equal(desktop.platform, 'desktop');
    assert.equal(desktop.os, 'Windows 10/11');
    assert.equal(desktop.browser, 'Chrome 120');
    assert.equal(desktop.deviceModel, null);
    assert.equal(desktop.revokedAt, null);
    assert.equal(desktop.active, true);
    assert.ok(desktop.ip);
    assert.ok(desktop.lastSeenAt);
    assert.ok(desktop.createdAt);
    assert.match(desktop.readableDevice, /Windows 10\/11 - Chrome 120/);
    assert.equal(desktop.clientPlatform, 'WEB');

    const mobile = list.json.data.find((d) => d.deviceId === 'device-iphone-1');
    assert.equal(mobile.platform, 'mobile');
    assert.equal(mobile.deviceModel, 'iPhone');
    assert.equal(mobile.os, 'iOS 17.2');
    assert.match(mobile.browser, /^Safari /);
    assert.equal(mobile.revokedAt, null, 'phone session stays active after web login');
    assert.equal(mobile.active, true);
    assert.match(mobile.readableDevice, /iPhone - iOS 17.2 - Safari/);

    // Super admin has access too.
    const superList = await request(base, `/api/admin/users/${userId}/devices`, {
      method: 'GET',
      headers: bearer(superAdmin.token),
    });
    assert.equal(superList.status, 200, superList.json?.message);

    // Normal user and anonymous are denied.
    const asUser = await request(base, `/api/admin/users/${userId}/devices`, {
      method: 'GET',
      headers: bearer(normalUser.token),
    });
    assert.equal(asUser.status, 403, asUser.json?.message);
    const anonymous = await request(base, `/api/admin/users/${userId}/devices`, { method: 'GET' });
    assert.equal(anonymous.status, 401, anonymous.json?.message);

    // Filter: active / revoked / all.
    const activeOnly = await request(base, `/api/admin/users/${userId}/devices?status=active`, {
      method: 'GET',
      headers: bearer(admin.token),
    });
    assert.equal(activeOnly.status, 200);
    assert.equal(activeOnly.json.meta.total, 2);
    assert.ok(activeOnly.json.data.some((d) => d.deviceId === 'device-win-1'));
    assert.ok(activeOnly.json.data.some((d) => d.deviceId === 'device-iphone-1'));

    const revokedOnly = await request(base, `/api/admin/users/${userId}/devices?status=revoked`, {
      method: 'GET',
      headers: bearer(admin.token),
    });
    assert.equal(revokedOnly.status, 200);
    assert.equal(revokedOnly.json.meta.total, 0);

    const all = await request(base, `/api/admin/users/${userId}/devices?status=all`, {
      method: 'GET',
      headers: bearer(admin.token),
    });
    assert.equal(all.json.meta.total, 2);

    // Pagination: newest first, page 2 has the older iPhone session.
    const page2 = await request(base, `/api/admin/users/${userId}/devices?page=2&limit=1`, {
      method: 'GET',
      headers: bearer(admin.token),
    });
    assert.equal(page2.status, 200);
    assert.equal(page2.json.data.length, 1);
    assert.equal(page2.json.meta.page, 2);
    assert.equal(page2.json.meta.limit, 1);
    assert.equal(page2.json.meta.total, 2);
    assert.equal(page2.json.meta.totalPages, 2);
    assert.equal(page2.json.data[0].deviceId, 'device-iphone-1');
  }));

  it('refresh stores the device info of the refresh request and keeps the deviceId', withServer(async (base) => {
    if (!dbReady) return;
    const phone = uniquePhone();
    const password = 'Passw0rd';
    const created = await request(base, '/api/auth/phone', {
      body: { phoneNumber: phone, password, mode: 'auto', deviceId: 'device-keep-1' },
      headers: { 'User-Agent': IPHONE_UA },
    });
    assert.equal(created.status, 201, created.json?.message);
    const userId = created.json.data.user.id;
    createdUserIds.push(userId);

    const refreshed = await request(base, '/api/v1/auth/refresh', {
      body: { refreshToken: created.json.data.refreshToken },
      headers: { 'User-Agent': WINDOWS_UA, 'X-Device-Id': 'device-refresh-header' },
    });
    assert.equal(refreshed.status, 200, refreshed.json?.message);

    const row = await prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(refreshed.json.data.refreshToken) },
    });
    assert.equal(row.deviceType, 'desktop');
    assert.equal(row.os, 'Windows 10/11');
    assert.equal(row.browser, 'Chrome 120');
    assert.equal(row.deviceId, 'device-refresh-header');
    assert.equal(row.platform, 'WEB');
  }));

  it('returns 404 for devices of an unknown user', withServer(async (base) => {
    if (!dbReady) return;
    const res = await request(base, '/api/admin/users/does-not-exist/devices', {
      method: 'GET',
      headers: bearer(admin.token),
    });
    assert.equal(res.status, 404, res.json?.message);
  }));
});
