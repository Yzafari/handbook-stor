import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { mock } from 'node:test';

process.env.NODE_ENV = process.env.NODE_ENV || 'test';
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'unit-test-secret-unit-test-secret-1234';
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64);

const PENDING = new Map();
const CHALLENGES = new Map();
const DEVICES = [];
const REFRESH_TOKENS = [];

function matchDate(value, condition) {
  if (!condition) return true;
  const time = new Date(value).getTime();
  if (condition.gt !== undefined && !(time > new Date(condition.gt).getTime())) return false;
  if (condition.lte !== undefined && !(time <= new Date(condition.lte).getTime())) return false;
  return true;
}

const prismaStub = {
  pendingLogin: {
    findMany: async ({ where }) => [...PENDING.values()]
      .filter((p) => p.userId === where.userId && p.status === where.status && matchDate(p.expiresAt, where.expiresAt))
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)),
    updateMany: async ({ where, data }) => {
      let count = 0;
      for (const p of PENDING.values()) {
        if (where.id !== undefined && p.id !== where.id) continue;
        if (where.userId !== undefined && p.userId !== where.userId) continue;
        if (where.status !== undefined && p.status !== where.status) continue;
        if (!matchDate(p.expiresAt, where.expiresAt)) continue;
        Object.assign(p, data);
        count += 1;
      }
      return { count };
    },
    findUnique: async ({ where }) => PENDING.get(where.id) ?? null,
    update: async ({ where, data }) => {
      const record = PENDING.get(where.id);
      if (!record) return null;
      Object.assign(record, data);
      return record;
    },
  },
  deviceChallenge: {
    findFirst: async ({ where }) => [...CHALLENGES.values()].find((c) => {
      if (where.pendingLoginId !== undefined && c.pendingLoginId !== where.pendingLoginId) return false;
      if (where.purpose !== undefined && c.purpose !== where.purpose) return false;
      if (where.verifiedAt !== undefined) {
        if (where.verifiedAt && typeof where.verifiedAt === 'object' && where.verifiedAt.not === null) {
          if (!c.verifiedAt) return false;
        } else if (where.verifiedAt === null) {
          if (c.verifiedAt) return false;
        }
      }
      if (where.NOT && where.NOT.id && c.id === where.NOT.id) return false;
      return true;
    }) ?? null,
    create: async ({ data }) => {
      const record = { id: `ch-${CHALLENGES.size + 1}`, createdAt: new Date(), attempts: 0, verifiedAt: null, ...data };
      CHALLENGES.set(record.id, record);
      return record;
    },
    findUnique: async ({ where }) => CHALLENGES.get(where.id) ?? null,
    update: async ({ where, data }) => {
      const record = CHALLENGES.get(where.id);
      if (record) Object.assign(record, data);
      return record;
    },
    updateMany: async ({ where, data }) => {
      const record = CHALLENGES.get(where.id);
      if (!record || (where.verifiedAt === null && record.verifiedAt)) return { count: 0 };
      Object.assign(record, data);
      return { count: 1 };
    },
  },
  device: {
    findFirst: async ({ where }) => DEVICES.find((d) => d.installationId === where.installationId && d.isActive === where.isActive) ?? null,
    findUnique: async ({ where }) => {
      if (where.userId_platform_installationId) {
        const key = where.userId_platform_installationId;
        return DEVICES.find((d) => d.userId === key.userId && d.platform === key.platform && d.installationId === key.installationId) ?? null;
      }
      return DEVICES.find((d) => d.id === where.id) ?? null;
    },
    create: async ({ data }) => {
      const record = { id: `dev-${DEVICES.length + 1}`, ...data };
      DEVICES.push(record);
      return record;
    },
    update: async ({ where, data }) => {
      const record = DEVICES.find((d) => d.id === where.id);
      if (record) Object.assign(record, data);
      return record;
    },
    findMany: async () => DEVICES.filter((d) => d.isTrusted && d.isActive),
  },
  user: { findUnique: async ({ where }) => (where.id === 'user-1' ? { id: 'user-1', role: 'USER' } : null) },
  refreshToken: {
    create: async ({ data }) => { const record = { id: `rt-${REFRESH_TOKENS.length + 1}`, revokedAt: null, ...data }; REFRESH_TOKENS.push(record); return record; },
    findMany: async ({ where = {} } = {}) => REFRESH_TOKENS.filter((t) =>
      (!where.userId || t.userId === where.userId) &&
      (!where.platform || t.platform === where.platform) &&
      (where.revokedAt === null ? t.revokedAt === null : true) &&
      (where.expiresAt?.gt ? t.expiresAt > where.expiresAt.gt : true),
    ),
    updateMany: async ({ where = {}, data = {} } = {}) => {
      let count = 0;
      for (const t of REFRESH_TOKENS) {
        const match =
          (!where.userId || t.userId === where.userId) &&
          (!where.platform || t.platform === where.platform) &&
          (!where.id || t.id === where.id) &&
          (where.revokedAt === null ? t.revokedAt === null : true);
        if (match && data.revokedAt) { t.revokedAt = data.revokedAt; count += 1; }
      }
      return { count };
    },
  },
  adminNotification: { create: async ({ data }) => ({ id: 'an-1', ...data }) },
  adminLog: { create: async () => ({}) },
  securityEvent: { create: async () => ({}) },
  $transaction: async (ops) => (typeof ops === 'function' ? ops(prismaStub) : ops),
};

mock.module('../src/config/database.js', { namedExports: { prisma: prismaStub }, defaultExport: prismaStub });
mock.module('../src/services/cache/redis-cache.js', {
  namedExports: {
    deleteCachedJson: async () => {},
    getCachedJson: async () => null,
    setCachedJson: async () => false,
    incrementRateLimitCounter: async () => 1,
    decrementRateLimitCounter: async () => {},
    resetRateLimitCounter: async () => {},
  },
});

const svc = await import('../src/services/authFlow.service.js');
const controller = await import('../src/controllers/authFlow.controller.js');

function fakePending(overrides = {}) {
  const now = Date.now();
  return {
    id: 'pl-web',
    userId: 'user-1',
    installationId: 'inst-web-secret',
    publicKey: '-----BEGIN PUBLIC KEY-----\nSECRETKEYMATERIAL\n-----END PUBLIC KEY-----',
    platform: 'web',
    model: 'Chrome on Windows',
    osVersion: null,
    appVersion: null,
    ipAddress: '203.0.113.7',
    userAgent: 'Mozilla/5.0 Test',
    status: 'PENDING',
    attempts: 0,
    maxAttempts: 5,
    createdAt: new Date(now - 1000),
    expiresAt: new Date(now + 60000),
    resolvedAt: null,
    ...overrides,
  };
}

function callHandler(handler, req) {
  return new Promise((resolve, reject) => {
    const res = {
      statusCode: 200,
      body: null,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; resolve(this); return this; },
      getHeader() { return undefined; },
    };
    handler(req, res, (error) => (error ? reject(error) : resolve(res)));
  });
}

function statusProof(pendingLoginId, installationId, privateKey, timestamp = Date.now()) {
  const ts = String(timestamp);
  const message = `login-status:${pendingLoginId}:${installationId}:${ts}`;
  return {
    timestamp: ts,
    signature: crypto.sign('sha256', Buffer.from(message), privateKey).toString('base64'),
  };
}

function proofHeaders(pendingLoginId, installationId, privateKey, timestamp = Date.now()) {
  const { timestamp: ts, signature } = statusProof(pendingLoginId, installationId, privateKey, timestamp);
  return {
    'x-installation-id': installationId,
    'x-device-timestamp': ts,
    'x-device-signature': signature,
  };
}

test('GET /pending-logins lists only active PENDING rows with safe metadata', async () => {
  PENDING.clear();
  CHALLENGES.clear();
  PENDING.set('pl-active', fakePending({ id: 'pl-active' }));
  PENDING.set('pl-expired', fakePending({ id: 'pl-expired', expiresAt: new Date(Date.now() - 5000) }));
  PENDING.set('pl-approved', fakePending({ id: 'pl-approved', status: 'APPROVED' }));

  const res = await callHandler(controller.listPendingLoginsHandler, { user: { id: 'user-1' } });
  assert.equal(res.statusCode, 200);
  const items = res.body.data;
  assert.equal(items.length, 1);
  assert.equal(items[0].pending_login_id, 'pl-active');
  assert.equal(items[0].device_name, 'Chrome on Windows');
  assert.equal(items[0].device_type, 'web');
  assert.equal(items[0].ip_address, '203.0.113.7');
  assert.ok(items[0].createdAt);
  assert.ok(items[0].expiresAt);

  const serialized = JSON.stringify(items);
  assert.ok(!serialized.includes('inst-web-secret'));
  assert.ok(!serialized.includes('SECRETKEYMATERIAL'));
  assert.ok(!('publicKey' in items[0]));
  assert.ok(!('installationId' in items[0]));
  assert.equal(PENDING.get('pl-expired').status, 'EXPIRED');
});

test('GET /login/status returns PENDING then EXPIRED and hides secrets', async () => {
  PENDING.clear();
  CHALLENGES.clear();
  const keys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const publicKey = keys.publicKey.export({ type: 'spki', format: 'pem' }).toString();
  PENDING.set('pl-web', fakePending({ publicKey }));

  const pendingRes = await callHandler(controller.pendingLoginStatusHandler, {
    query: { pending_login_id: 'pl-web', installation_id: 'inst-web-secret' },
    params: {},
    headers: proofHeaders('pl-web', 'inst-web-secret', keys.privateKey),
  });
  assert.equal(pendingRes.statusCode, 200);
  assert.equal(pendingRes.body.data.status, 'PENDING');
  assert.ok(!JSON.stringify(pendingRes.body.data).includes('SECRETKEYMATERIAL'));

  PENDING.set('pl-web', fakePending({ publicKey, expiresAt: new Date(Date.now() - 1000) }));
  const expiredRes = await callHandler(controller.pendingLoginStatusHandler, {
    query: { pending_login_id: 'pl-web', installation_id: 'inst-web-secret' },
    params: {},
    headers: proofHeaders('pl-web', 'inst-web-secret', keys.privateKey),
  });
  assert.equal(expiredRes.body.data.status, 'EXPIRED');
  assert.equal(PENDING.get('pl-web').status, 'EXPIRED');
});

test('GET /login/status rejects unauthorized polling with only pending id and installation id', async () => {
  PENDING.clear();
  CHALLENGES.clear();
  const keys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const publicKey = keys.publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const otherKeys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  PENDING.set('pl-web', fakePending({ publicKey }));

  // No proof at all: guessed id + installation id must not reveal metadata.
  await assert.rejects(
    () => callHandler(controller.pendingLoginStatusHandler, {
      query: { pending_login_id: 'pl-web', installation_id: 'inst-web-secret' },
      params: {},
      headers: {},
    }),
    (error) => error.status === 401 && error.code === 'UNAUTHORIZED',
  );

  // Forged proof signed by another device key is rejected.
  await assert.rejects(
    () => callHandler(controller.pendingLoginStatusHandler, {
      query: { pending_login_id: 'pl-web', installation_id: 'inst-web-secret' },
      params: {},
      headers: proofHeaders('pl-web', 'inst-web-secret', otherKeys.privateKey),
    }),
    (error) => error.status === 401 && error.code === 'UNAUTHORIZED',
  );

  // Stale proof is rejected even with the correct initiating key.
  await assert.rejects(
    () => callHandler(controller.pendingLoginStatusHandler, {
      query: { pending_login_id: 'pl-web', installation_id: 'inst-web-secret' },
      params: {},
      headers: proofHeaders('pl-web', 'inst-web-secret', keys.privateKey, Date.now() - 10 * 60 * 1000),
    }),
    (error) => error.status === 401 && error.code === 'UNAUTHORIZED',
  );
  assert.equal(PENDING.get('pl-web').status, 'PENDING');
});

test('GET /login/status rejects another installation and unknown ids', async () => {
  PENDING.clear();
  CHALLENGES.clear();
  const keys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const publicKey = keys.publicKey.export({ type: 'spki', format: 'pem' }).toString();
  PENDING.set('pl-web', fakePending({ publicKey }));

  await assert.rejects(
    () => svc.getPendingLoginStatus('pl-web', {
      installationId: 'other-install',
      ...statusProof('pl-web', 'other-install', keys.privateKey),
    }),
    (error) => error.status === 401 && error.code === 'UNAUTHORIZED',
  );
  await assert.rejects(
    () => svc.getPendingLoginStatus('missing-id', { userId: 'user-1' }),
    (error) => error.status === 404,
  );
  await assert.rejects(
    () => svc.getPendingLoginStatus('pl-web', { userId: 'user-2' }),
    (error) => error.status === 404,
  );
  await assert.rejects(
    () => svc.getPendingLoginStatus('pl-web', {}),
    (error) => error.status === 400,
  );
});

test('POST /pending-logins/:id/reject rejects only own pending login and is single use', async () => {
  PENDING.clear();
  CHALLENGES.clear();
  PENDING.set('pl-web', fakePending());

  // Another authenticated user must not reject this pending login.
  await assert.rejects(
    () => callHandler(controller.rejectPendingLoginHandler, { user: { id: 'user-2' }, params: { id: 'pl-web' } }),
    (error) => error.status === 404,
  );
  assert.equal(PENDING.get('pl-web').status, 'PENDING');

  const res = await callHandler(controller.rejectPendingLoginHandler, { user: { id: 'user-1' }, params: { id: 'pl-web' } });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.status, 'REJECTED');
  assert.equal(PENDING.get('pl-web').status, 'REJECTED');

  await assert.rejects(
    () => svc.rejectPendingLogin('pl-web', { user: { id: 'user-1' } }),
    (error) => error.code === 'INVALID_STATUS',
  );
});

test('reject marks an expired pending login EXPIRED instead of REJECTED', async () => {
  PENDING.clear();
  CHALLENGES.clear();
  PENDING.set('pl-web', fakePending({ expiresAt: new Date(Date.now() - 1000) }));
  await assert.rejects(
    () => svc.rejectPendingLogin('pl-web', { user: { id: 'user-1' } }),
    (error) => error.status === 400 && error.code === 'EXPIRED',
  );
  assert.equal(PENDING.get('pl-web').status, 'EXPIRED');
});

test('trusted device approves via verify-challenge without tokens, initiating web device claims once and status becomes CONSUMED', async () => {
  PENDING.clear();
  CHALLENGES.clear();
  DEVICES.length = 0;
  REFRESH_TOKENS.length = 0;

  const webKeys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const mobileKeys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const webPublicPem = webKeys.publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const mobilePublicPem = mobileKeys.publicKey.export({ type: 'spki', format: 'pem' }).toString();

  DEVICES.push({
    id: 'dev-trusted',
    userId: 'user-1',
    platform: 'MOBILE',
    installationId: 'inst-mobile',
    isTrusted: true,
    isActive: true,
    publicKey: mobilePublicPem,
    status: 'ACTIVE',
  });
  PENDING.set('pl-web', fakePending({ publicKey: webPublicPem, installationId: 'inst-web-secret', platform: 'web' }));

  // Initiating device cannot claim before approval.
  await assert.rejects(
    () => svc.issueChallenge(
      { installation_id: 'inst-web-secret', purpose: 'LOGIN_CLAIM', pending_login_id: 'pl-web', platform: 'WEB' },
      { path: '/api/auth/login/challenge' },
    ),
    (error) => error.code === 'UNAUTHORIZED' || error.code === 'INVALID_PENDING_LOGIN',
  );

  // Trusted device gets a LOGIN challenge for the pending login.
  const approval = await svc.issueChallenge(
    { installation_id: 'inst-mobile', purpose: 'LOGIN', pending_login_id: 'pl-web', platform: 'MOBILE' },
    { path: '/api/auth/login/challenge' },
  );
  assert.ok(approval.challenge_id);
  const approvalSignature = crypto.sign('sha256', Buffer.from(approval.challenge), mobileKeys.privateKey).toString('base64');
  const approved = await svc.verifyChallenge(
    {
      installation_id: 'inst-mobile',
      challenge_id: approval.challenge_id,
      challenge: approval.challenge,
      signature: approvalSignature,
      pending_login_id: 'pl-web',
    },
    { path: '/api/auth/login/verify-challenge', headers: {} },
  );
  // The approving device gets only an approval confirmation, never session tokens.
  assert.equal(approved.approved, true);
  assert.equal(approved.status, 'APPROVED');
  assert.equal(approved.pending_login_id, 'pl-web');
  assert.ok(!('access_token' in approved));
  assert.ok(!('refresh_token' in approved));
  assert.equal(REFRESH_TOKENS.length, 0);
  assert.equal(PENDING.get('pl-web').status, 'APPROVED');

  // Replaying the approval challenge is rejected.
  await assert.rejects(
    () => svc.verifyChallenge(
      {
        installation_id: 'inst-mobile',
        challenge_id: approval.challenge_id,
        challenge: approval.challenge,
        signature: approvalSignature,
        pending_login_id: 'pl-web',
      },
      { path: '/api/auth/login/verify-challenge', headers: {} },
    ),
    (error) => error.code === 'REPLAY_DETECTED',
  );

  // Initiating web device now exists as active with its registered key.
  const webDevice = DEVICES.find((d) => d.installationId === 'inst-web-secret');
  assert.ok(webDevice && webDevice.isActive && webDevice.publicKey === webPublicPem);

  // Initiating device claims the session with its own key once.
  const claim = await svc.issueChallenge(
    { installation_id: 'inst-web-secret', purpose: 'LOGIN_CLAIM', pending_login_id: 'pl-web', platform: 'WEB' },
    { path: '/api/auth/login/challenge' },
  );
  const claimSignature = crypto.sign('sha256', Buffer.from(claim.challenge), webKeys.privateKey).toString('base64');
  const claimed = await svc.verifyChallenge(
    {
      installation_id: 'inst-web-secret',
      challenge_id: claim.challenge_id,
      challenge: claim.challenge,
      signature: claimSignature,
      pending_login_id: 'pl-web',
    },
    { path: '/api/auth/login/verify-challenge', headers: {} },
  );
  assert.ok(claimed.access_token);
  assert.ok(claimed.refresh_token);
  assert.equal(claimed.device_id, webDevice.id);
  assert.equal(REFRESH_TOKENS.length, 1);
  assert.equal(REFRESH_TOKENS[0].deviceId, webDevice.id);
  assert.equal(PENDING.get('pl-web').status, 'CONSUMED');

  const status = await svc.getPendingLoginStatus('pl-web', {
    installationId: 'inst-web-secret',
    ...statusProof('pl-web', 'inst-web-secret', webKeys.privateKey),
  });
  assert.equal(status.status, 'CONSUMED');

  // A second claim is refused.
  await assert.rejects(
    () => svc.issueChallenge(
      { installation_id: 'inst-web-secret', purpose: 'LOGIN_CLAIM', pending_login_id: 'pl-web', platform: 'WEB' },
      { path: '/api/auth/login/challenge' },
    ),
    (error) => error.code === 'CONSUMED' || error.code === 'INVALID_PENDING_LOGIN',
  );
});

test('REST approve confirms without session tokens and persists CONSUMED when the new device claims', async () => {
  PENDING.clear();
  CHALLENGES.clear();
  DEVICES.length = 0;
  REFRESH_TOKENS.length = 0;

  const webKeys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const webPublicPem = webKeys.publicKey.export({ type: 'spki', format: 'pem' }).toString();
  PENDING.set('pl-web', fakePending({ publicKey: webPublicPem, installationId: 'inst-web-secret', platform: 'web' }));

  const approved = await callHandler(controller.approvePendingLoginHandler, {
    user: { id: 'user-1' },
    params: { id: 'pl-web' },
    ip: '203.0.113.9',
    headers: {},
  });
  assert.equal(approved.statusCode, 200);
  assert.equal(approved.body.data.approved, true);
  assert.equal(approved.body.data.status, 'APPROVED');
  assert.ok(!('access_token' in approved.body.data));
  assert.ok(!('refresh_token' in approved.body.data));
  assert.equal(REFRESH_TOKENS.length, 0);
  assert.equal(PENDING.get('pl-web').status, 'APPROVED');

  const webDevice = DEVICES.find((d) => d.installationId === 'inst-web-secret');
  assert.ok(webDevice && webDevice.isActive && webDevice.isTrusted);

  const claim = await svc.issueChallenge(
    { installation_id: 'inst-web-secret', purpose: 'LOGIN_CLAIM', pending_login_id: 'pl-web', platform: 'WEB' },
    { path: '/api/auth/login/challenge' },
  );
  const claimed = await svc.verifyChallenge(
    {
      installation_id: 'inst-web-secret',
      challenge_id: claim.challenge_id,
      challenge: claim.challenge,
      signature: crypto.sign('sha256', Buffer.from(claim.challenge), webKeys.privateKey).toString('base64'),
      pending_login_id: 'pl-web',
    },
    { path: '/api/auth/login/verify-challenge', headers: {} },
  );
  assert.ok(claimed.access_token);
  assert.equal(claimed.device_id, webDevice.id);
  assert.equal(REFRESH_TOKENS.length, 1);
  assert.equal(REFRESH_TOKENS[0].deviceId, webDevice.id);
  assert.equal(PENDING.get('pl-web').status, 'CONSUMED');
});

test('status endpoint returns persisted CONSUMED status directly', async () => {
  PENDING.clear();
  CHALLENGES.clear();
  PENDING.set('pl-consumed', fakePending({ id: 'pl-consumed', status: 'CONSUMED' }));
  const res = await svc.getPendingLoginStatus('pl-consumed', { userId: 'user-1' });
  assert.equal(res.status, 'CONSUMED');
});

test('two simultaneous LOGIN_CLAIM verifications cannot both receive tokens', async () => {
  PENDING.clear();
  CHALLENGES.clear();
  DEVICES.length = 0;
  REFRESH_TOKENS.length = 0;

  const webKeys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const webPublicPem = webKeys.publicKey.export({ type: 'spki', format: 'pem' }).toString();
  PENDING.set('pl-web', fakePending({ publicKey: webPublicPem, installationId: 'inst-web-secret', platform: 'web', status: 'APPROVED' }));
  DEVICES.push({
    id: 'dev-web',
    userId: 'user-1',
    platform: 'WEB',
    installationId: 'inst-web-secret',
    isTrusted: true,
    isActive: true,
    publicKey: webPublicPem,
    status: 'ACTIVE',
  });

  const claimA = await svc.issueChallenge(
    { installation_id: 'inst-web-secret', purpose: 'LOGIN_CLAIM', pending_login_id: 'pl-web', platform: 'WEB' },
    { path: '/api/auth/login/challenge' },
  );
  const claimB = await svc.issueChallenge(
    { installation_id: 'inst-web-secret', purpose: 'LOGIN_CLAIM', pending_login_id: 'pl-web', platform: 'WEB' },
    { path: '/api/auth/login/challenge' },
  );
  assert.notEqual(claimA.challenge_id, claimB.challenge_id);

  const verifyClaim = (claim) => svc.verifyChallenge(
    {
      installation_id: 'inst-web-secret',
      challenge_id: claim.challenge_id,
      challenge: claim.challenge,
      signature: crypto.sign('sha256', Buffer.from(claim.challenge), webKeys.privateKey).toString('base64'),
      pending_login_id: 'pl-web',
    },
    { path: '/api/auth/login/verify-challenge', headers: {} },
  );

  const results = await Promise.allSettled([verifyClaim(claimA), verifyClaim(claimB)]);
  const fulfilled = results.filter((r) => r.status === 'fulfilled');
  const rejected = results.filter((r) => r.status === 'rejected');
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.ok(fulfilled[0].value.access_token);
  assert.ok(fulfilled[0].value.refresh_token);
  assert.equal(REFRESH_TOKENS.length, 1);
  assert.equal(PENDING.get('pl-web').status, 'CONSUMED');
  const reason = rejected[0].reason;
  assert.ok(
    reason?.status === 409 || reason?.code === 'CONSUMED' || reason?.code === 'INVALID_PENDING_LOGIN',
    `unexpected rejection: ${reason?.code}`,
  );
});

test('a non-trusted different device cannot approve another installation pending login', async () => {
  PENDING.clear();
  CHALLENGES.clear();
  DEVICES.length = 0;
  DEVICES.push({
    id: 'dev-other',
    userId: 'user-1',
    platform: 'MOBILE',
    installationId: 'inst-other',
    isTrusted: false,
    isActive: true,
    publicKey: 'pk',
    status: 'ACTIVE',
  });
  PENDING.set('pl-web', fakePending());

  await assert.rejects(
    () => svc.issueChallenge(
      { installation_id: 'inst-other', purpose: 'LOGIN', pending_login_id: 'pl-web', platform: 'MOBILE' },
      { path: '/api/auth/login/challenge' },
    ),
    (error) => error.code === 'INVALID_PENDING_LOGIN',
  );
});

test('challenge lockout still blocks verification after max attempts', async () => {
  PENDING.clear();
  CHALLENGES.clear();
  DEVICES.length = 0;
  const keys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const publicPem = keys.publicKey.export({ type: 'spki', format: 'pem' }).toString();
  DEVICES.push({
    id: 'dev-1',
    userId: 'user-1',
    platform: 'MOBILE',
    installationId: 'inst-mobile',
    isTrusted: true,
    isActive: true,
    publicKey: publicPem,
    status: 'ACTIVE',
  });
  PENDING.set('pl-web', fakePending());

  const approval = await svc.issueChallenge(
    { installation_id: 'inst-mobile', purpose: 'LOGIN', pending_login_id: 'pl-web', platform: 'MOBILE' },
    { path: '/api/auth/login/challenge' },
  );
  const challengeRecord = CHALLENGES.get(approval.challenge_id);
  challengeRecord.attempts = challengeRecord.maxAttempts || 5;

  await assert.rejects(
    () => svc.verifyChallenge(
      {
        installation_id: 'inst-mobile',
        challenge_id: approval.challenge_id,
        challenge: approval.challenge,
        signature: crypto.sign('sha256', Buffer.from(approval.challenge), keys.privateKey).toString('base64'),
        pending_login_id: 'pl-web',
      },
      { path: '/api/auth/login/verify-challenge', headers: {} },
    ),
    (error) => error.status === 423 && error.code === 'CHALLENGE_LOCKED',
  );
});
