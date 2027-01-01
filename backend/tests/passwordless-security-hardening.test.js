import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { mock } from 'node:test';

process.env.NODE_ENV = process.env.NODE_ENV || 'test';
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'unit-test-secret-unit-test-secret-1234';
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64);

const USERS = new Map();
const DEVICES = [];
const PENDING = new Map();
const CODES = new Map();
const RECOVERY = new Map();
const ATTEMPTS = [];
let userSeq = 0;
let codeSeq = 0;

function findUser(where = {}) {
  if (where.id) return USERS.get(where.id) ?? null;
  if (where.identifier) return [...USERS.values()].find((u) => u.identifier === where.identifier) ?? null;
  if (where.phoneNumber) return [...USERS.values()].find((u) => u.phoneNumber === where.phoneNumber) ?? null;
  return null;
}

const prismaStub = {
  user: {
    findUnique: async ({ where }) => findUser(where),
    findFirst: async ({ where }) => {
      if (where?.OR) {
        return [...USERS.values()].find((u) => where.OR.some((cond) =>
          (cond.identifier && u.identifier === cond.identifier) ||
          (cond.phoneNumber && u.phoneNumber === cond.phoneNumber))) ?? null;
      }
      return findUser(where);
    },
    create: async ({ data }) => {
      userSeq += 1;
      const rec = {
        id: `user-${userSeq}`,
        role: 'USER',
        isActive: true,
        tokenVersion: 0,
        failedLoginCount: 0,
        securityAnswerAttempts: 0,
        securityAnswerLockedUntil: null,
        ...data,
      };
      USERS.set(rec.id, rec);
      return rec;
    },
    update: async ({ where, data }) => {
      const rec = findUser(where);
      if (!rec) return null;
      for (const [key, value] of Object.entries(data)) {
        if (value && typeof value === 'object' && typeof value.increment === 'number') {
          rec[key] = (rec[key] || 0) + value.increment;
        } else {
          rec[key] = value;
        }
      }
      return rec;
    },
  },
  device: {
    findMany: async ({ where = {} } = {}) => DEVICES.filter((d) =>
      (!where.userId || d.userId === where.userId) &&
      (where.isTrusted === undefined || d.isTrusted === where.isTrusted) &&
      (where.isActive === undefined || d.isActive === where.isActive)),
    findFirst: async ({ where = {} } = {}) => DEVICES.find((d) =>
      (!where.installationId || d.installationId === where.installationId) &&
      (where.isActive === undefined || d.isActive === where.isActive)) ?? null,
    findUnique: async ({ where = {} }) => {
      if (where.userId_platform_installationId) {
        const key = where.userId_platform_installationId;
        return DEVICES.find((d) => d.userId === key.userId && d.platform === key.platform && d.installationId === key.installationId) ?? null;
      }
      return DEVICES.find((d) => d.id === where.id) ?? null;
    },
    create: async ({ data }) => {
      const rec = { id: `dev-${DEVICES.length + 1}`, ...data };
      DEVICES.push(rec);
      return rec;
    },
    update: async ({ where, data }) => {
      const rec = DEVICES.find((d) => d.id === where.id);
      if (rec) Object.assign(rec, data);
      return rec;
    },
  },
  pendingLogin: {
    create: async ({ data }) => {
      const rec = { id: `pl-${PENDING.size + 1}`, createdAt: new Date(), ...data };
      PENDING.set(rec.id, rec);
      return rec;
    },
    findUnique: async ({ where }) => PENDING.get(where.id) ?? null,
    update: async ({ where, data }) => {
      const rec = PENDING.get(where.id);
      if (rec) Object.assign(rec, data);
      return rec;
    },
    updateMany: async ({ where, data }) => {
      let count = 0;
      for (const rec of PENDING.values()) {
        if (where.id && rec.id !== where.id) continue;
        if (where.status && rec.status !== where.status) continue;
        Object.assign(rec, data);
        count += 1;
      }
      return { count };
    },
    findMany: async () => [...PENDING.values()],
  },
  deviceChallenge: {
    findFirst: async () => null,
    create: async ({ data }) => ({ id: 'ch-1', ...data }),
  },
  activationCode: {
    findUnique: async ({ where }) => CODES.get(where.code) ?? CODES.get(where.id) ?? null,
    create: async ({ data }) => {
      codeSeq += 1;
      const rec = { id: `ac-${codeSeq}`, status: 'ACTIVE', attempts: 0, maxAttempts: 5, usedAt: null, ...data };
      CODES.set(rec.code, rec);
      return rec;
    },
    update: async ({ where, data }) => {
      const rec = CODES.get(where.id) ?? [...CODES.values()].find((c) => c.id === where.id);
      if (rec) Object.assign(rec, data);
      return rec;
    },
  },
  recoveryCode: {
    findUnique: async ({ where }) => [...RECOVERY.values()].find((r) => r.codeHash === where.codeHash) ?? null,
    updateMany: async () => ({ count: 1 }),
  },
  refreshToken: {
    create: async ({ data }) => ({ id: 'rt-1', ...data }),
    findUnique: async () => null,
    findMany: async () => [],
    updateMany: async () => ({ count: 0 }),
  },
  adminNotification: { create: async ({ data }) => ({ id: 'an-1', ...data }) },
  adminLog: { create: async () => ({}) },
  loginAttempt: {
    create: async ({ data }) => {
      const rec = { id: `la-${ATTEMPTS.length + 1}`, createdAt: new Date(), ...data };
      ATTEMPTS.push(rec);
      return rec;
    },
    findMany: async ({ where = {} } = {}) => ATTEMPTS.filter((a) =>
      (!where.identifier?.contains || String(a.identifier || '').includes(where.identifier.contains)) &&
      (!where.outcome || a.outcome === where.outcome)),
    count: async ({ where = {} } = {}) => ATTEMPTS.filter((a) =>
      (!where.identifier?.contains || String(a.identifier || '').includes(where.identifier.contains)) &&
      (!where.outcome || a.outcome === where.outcome)).length,
    groupBy: async ({ where = {} } = {}) => {
      const rows = ATTEMPTS.filter((a) =>
        (!where.identifier?.contains || String(a.identifier || '').includes(where.identifier.contains)) &&
        (!where.outcome || a.outcome === where.outcome));
      const map = new Map();
      for (const row of rows) {
        const key = `${row.identifier || ''}|${row.phoneNumber || ''}|${row.outcome}`;
        const entry = map.get(key) || { identifier: row.identifier, phoneNumber: row.phoneNumber, outcome: row.outcome, _count: { _all: 0 }, _max: { createdAt: row.createdAt } };
        entry._count._all += 1;
        if (new Date(row.createdAt) > new Date(entry._max.createdAt)) entry._max.createdAt = row.createdAt;
        map.set(key, entry);
      }
      return [...map.values()];
    },
  },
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

const { deviceRegister, activate, verifySecurityAnswer, redeemRecoveryCode, rejectPendingLogin } = await import('../src/services/authFlow.service.js');
const { register, registerWithPhone } = await import('../src/services/auth.service.js');
const { hashSecurityAnswer } = await import('../src/utils/securityAnswer.util.js');
const { createActivationCodes, listLoginAttempts } = await import('../src/services/admin.service.js');
const { authKey } = await import('../src/middlewares/rateLimit.middleware.js');

function makeRsaPublicKeyPem() {
  const { publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  return publicKey.export({ type: 'spki', format: 'pem' }).toString();
}

function resetState() {
  USERS.clear();
  DEVICES.length = 0;
  PENDING.clear();
  CODES.clear();
  ATTEMPTS.length = 0;
  userSeq = 0;
  codeSeq = 0;
}

const reqStub = { ip: '1.2.3.4', headers: { 'user-agent': 'test-agent' } };

test('auth rate-limit key ignores client-controlled identifier and installation id', () => {
  const a = authKey({ ip: '5.6.7.8', path: '/auth/login/init', body: { identifier: 'a', installation_id: 'x' } });
  const b = authKey({ ip: '5.6.7.8', path: '/auth/login/init', body: { identifier: 'b', installation_id: 'y' } });
  const c = authKey({ ip: '9.9.9.9', path: '/auth/login/init', body: { identifier: 'a', installation_id: 'x' } });
  assert.equal(a, b);
  assert.notEqual(a, c);
});

test('legacy phone register stores the security question and a hashed answer', async () => {
  resetState();
  const user = await register({
    phone: '09121234567',
    password: 'secret123',
    fullName: 'Legacy User',
    securityQuestion: 'First pet?',
    securityAnswer: '  Buddy  ',
  });
  assert.equal(user.securityQuestion, 'First pet?');
  const stored = USERS.get(user.id);
  assert.equal(stored.securityQuestion, 'First pet?');
  assert.equal(stored.securityAnswerHash, hashSecurityAnswer('buddy'));
  assert.notEqual(stored.securityAnswerHash, 'Buddy');
});

test('legacy email register stores the security question and a hashed answer', async () => {
  resetState();
  const user = await register({
    email: 'legacy@example.com',
    password: 'secret123',
    fullName: 'Legacy Email User',
    securityQuestion: 'Favorite city?',
    securityAnswer: 'Shiraz',
  });
  const stored = USERS.get(user.id);
  assert.equal(stored.securityQuestion, 'Favorite city?');
  assert.equal(stored.securityAnswerHash, hashSecurityAnswer('shiraz'));
});

test('registerWithPhone stores the security question and hashed answer', async () => {
  resetState();
  const user = await registerWithPhone({
    phoneNumber: '09121234568',
    password: 'secret123',
    securityQuestion: 'Teacher name?',
    securityAnswer: 'Sara',
  });
  assert.equal(user.securityQuestion, 'Teacher name?');
  const stored = USERS.get(user.id);
  assert.equal(stored.securityAnswerHash, hashSecurityAnswer('sara'));
});

test('deviceRegister does not create an account for an unknown identifier', async () => {
  resetState();
  const res = await deviceRegister({ identifier: 'unknown-id', installation_id: 'inst-1' }, reqStub);
  assert.equal(res.requires_activation_code, true);
  assert.equal(USERS.size, 0);
  assert.ok(ATTEMPTS.some((a) => a.action === 'LOGIN_INIT' && a.outcome === 'FAILED' && a.reason === 'UNKNOWN_ACCOUNT' && a.identifier === 'unknown-id'));
});

test('deviceRegister returns the security question when no trusted device exists', async () => {
  resetState();
  await prismaStub.user.create({ data: { identifier: '09120000000', phoneNumber: '09120000000', securityQuestion: 'Pet?', securityAnswerHash: hashSecurityAnswer('cat') } });
  const res = await deviceRegister({ identifier: '09120000000', installation_id: 'inst-1' }, reqStub);
  assert.equal(res.requires_security_answer, true);
  assert.equal(res.security_question, 'Pet?');
  assert.equal(PENDING.size, 0);
});

test('verifySecurityAnswer rejects a wrong answer, counts it and locks after max attempts', async () => {
  resetState();
  const user = await prismaStub.user.create({ data: { identifier: '09121111111', phoneNumber: '09121111111', securityQuestion: 'Pet?', securityAnswerHash: hashSecurityAnswer('cat'), securityAnswerAttempts: 4 } });
  await assert.rejects(
    () => verifySecurityAnswer({ identifier: '09121111111', installation_id: 'inst-1', answer: 'dog' }, reqStub),
    (err) => err.code === 'INVALID_SECURITY_ANSWER',
  );
  const afterFail = USERS.get(user.id);
  assert.equal(afterFail.securityAnswerAttempts, 5);
  assert.ok(afterFail.securityAnswerLockedUntil instanceof Date);
  assert.ok(ATTEMPTS.some((a) => a.action === 'SECURITY_ANSWER_FAILED' && a.reason === 'WRONG_ANSWER'));

  await assert.rejects(
    () => verifySecurityAnswer({ identifier: '09121111111', installation_id: 'inst-1', answer: 'cat' }, reqStub),
    (err) => err.code === 'INVALID_SECURITY_ANSWER',
  );
  assert.ok(ATTEMPTS.some((a) => a.action === 'SECURITY_ANSWER_FAILED' && a.reason === 'LOCKED'));
  assert.equal(PENDING.size, 0);
});

test('verifySecurityAnswer with the correct answer approves a pending login and trusts the device', async () => {
  resetState();
  const user = await prismaStub.user.create({ data: { identifier: '09122222222', phoneNumber: '09122222222', securityQuestion: 'Pet?', securityAnswerHash: hashSecurityAnswer('cat'), securityAnswerAttempts: 2 } });
  const res = await verifySecurityAnswer({
    identifier: '09122222222',
    installation_id: 'inst-new',
    answer: 'CAT',
    public_key: makeRsaPublicKeyPem(),
    device_info: { platform: 'android' },
  }, reqStub);
  assert.equal(res.status, 'APPROVED');
  assert.ok(res.pending_login_id);
  const pending = PENDING.get(res.pending_login_id);
  assert.equal(pending.status, 'APPROVED');
  assert.equal(pending.userId, user.id);
  const device = DEVICES.find((d) => d.installationId === 'inst-new' && d.userId === user.id);
  assert.ok(device);
  assert.equal(device.isTrusted, true);
  assert.equal(USERS.get(user.id).securityAnswerAttempts, 0);
  assert.ok(ATTEMPTS.some((a) => a.action === 'SECURITY_ANSWER_VERIFIED' && a.outcome === 'SUCCESS'));
});

test('activate rejects unbound and mismatched codes and accepts a code bound to the account identifier', async () => {
  resetState();
  const user = await prismaStub.user.create({ data: { identifier: '09123333333', phoneNumber: '09123333333' } });
  CODES.set('11111111', { id: 'ac-unbound', code: '11111111', status: 'ACTIVE', expiresAt: new Date(Date.now() + 60000), attempts: 0, maxAttempts: 5, userId: null, identifier: null });
  CODES.set('22222222', { id: 'ac-other', code: '22222222', status: 'ACTIVE', expiresAt: new Date(Date.now() + 60000), attempts: 0, maxAttempts: 5, userId: null, identifier: 'someone-else' });

  await assert.rejects(
    () => activate({ identifier: '09123333333', installation_id: 'inst-1', code: '11111111' }, reqStub),
    (err) => err.code === 'INVALID_CODE',
  );
  await assert.rejects(
    () => activate({ identifier: '09123333333', installation_id: 'inst-1', code: '22222222' }, reqStub),
    (err) => err.code === 'INVALID_CODE',
  );
  assert.ok(ATTEMPTS.some((a) => a.action === 'ACTIVATION_FAILED' && a.reason === 'UNBOUND_CODE'));
  assert.ok(ATTEMPTS.some((a) => a.action === 'ACTIVATION_FAILED' && a.reason === 'CODE_IDENTIFIER_MISMATCH'));

  CODES.set('33333333', { id: 'ac-good', code: '33333333', status: 'ACTIVE', expiresAt: new Date(Date.now() + 60000), attempts: 0, maxAttempts: 5, userId: null, identifier: '09123333333' });
  const res = await activate({ identifier: '09123333333', installation_id: 'inst-2', code: '33333333', device_info: { platform: 'android' } }, reqStub);
  assert.ok(res.access_token);
  assert.ok(res.refresh_token);
  assert.equal(CODES.get('33333333').status, 'USED');
  assert.equal(CODES.get('33333333').identifier, '09123333333');
  assert.equal(CODES.get('33333333').userId, user.id);
});

test('redeemRecoveryCode returns the generic invalid-code error for an unknown account', async () => {
  resetState();
  await assert.rejects(
    () => redeemRecoveryCode({ identifier: 'missing-user', installation_id: 'inst-1', recovery_code: 'ABC' }, reqStub),
    (err) => err.status === 400 && err.code === 'INVALID_RECOVERY_CODE',
  );
  assert.ok(ATTEMPTS.some((a) => a.action === 'RECOVERY_FAILED' && a.reason === 'UNKNOWN_ACCOUNT' && a.identifier === 'missing-user'));
});

test('rejectPendingLogin records a rejected request with identifier and phone number', async () => {
  resetState();
  const user = await prismaStub.user.create({ data: { identifier: '09124444444', phoneNumber: '09124444444' } });
  const pending = await prismaStub.pendingLogin.create({ data: { userId: user.id, installationId: 'inst-9', status: 'PENDING', expiresAt: new Date(Date.now() + 60000) } });
  const res = await rejectPendingLogin(pending.id, { user: { id: user.id } });
  assert.equal(res.status, 'REJECTED');
  const row = ATTEMPTS.find((a) => a.action === 'LOGIN_REJECTED');
  assert.ok(row);
  assert.equal(row.outcome, 'REJECTED');
  assert.equal(row.identifier, '09124444444');
  assert.equal(row.phoneNumber, '09124444444');
});

test('admin activation codes require an account and bind to its identifier', async () => {
  resetState();
  await assert.rejects(
    () => createActivationCodes({ body: {}, actor: { id: 'admin-1' } }),
    (err) => err.status === 400 && err.code === 'VALIDATION_ERROR',
  );
  const user = await prismaStub.user.create({ data: { identifier: '09125555555', phoneNumber: '09125555555' } });
  const codes = await createActivationCodes({ body: { identifier: '09125555555', count: 2 }, actor: { id: 'admin-1' } });
  assert.equal(codes.length, 2);
  for (const code of codes) {
    assert.equal(code.userId, user.id);
    assert.equal(code.identifier, '09125555555');
  }
});

test('admin login attempts summary groups counts per identifier', async () => {
  resetState();
  await prismaStub.loginAttempt.create({ data: { identifier: '09126666666', phoneNumber: '09126666666', action: 'LOGIN_INIT', outcome: 'FAILED' } });
  await prismaStub.loginAttempt.create({ data: { identifier: '09126666666', phoneNumber: '09126666666', action: 'LOGIN_REJECTED', outcome: 'REJECTED' } });
  await prismaStub.loginAttempt.create({ data: { identifier: '09126666666', phoneNumber: '09126666666', action: 'LOGIN_INIT', outcome: 'PENDING' } });
  const result = await listLoginAttempts({ page: 1, limit: 10, identifier: '09126666666' });
  assert.equal(result.items.length, 3);
  assert.equal(result.summary.length, 1);
  assert.equal(result.summary[0].total, 3);
  assert.equal(result.summary[0].failed, 1);
  assert.equal(result.summary[0].rejected, 1);
  assert.equal(result.summary[0].pending, 1);
  assert.equal(result.summary[0].phoneNumber, '09126666666');
});
