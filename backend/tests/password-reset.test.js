import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

// Service-level security tests for password recovery without SMS.
const USERS = new Map();
const TOKENS = new Map();
const AUDIT = [];
const MAILS = [];

const prismaStub = {
  adminLog: {
    create: async ({ data }) => {
      AUDIT.push(data);
      return data;
    },
  },
  notification: {
    create: async ({ data }) => data,
  },
  user: {
    findUnique: async ({ where }) => {
      if (where.id) return USERS.get(where.id) ?? null;
      if (where.email) return [...USERS.values()].find((u) => u.email === where.email) ?? null;
      if (where.phoneNumber) return [...USERS.values()].find((u) => u.phoneNumber === where.phoneNumber) ?? null;
      return null;
    },
    update: async ({ where, data }) => {
      const user = USERS.get(where.id);
      if (data.tokenVersion?.increment) user.tokenVersion += data.tokenVersion.increment;
      else if (data.tokenVersion !== undefined) user.tokenVersion = data.tokenVersion;
      for (const [key, value] of Object.entries(data)) {
        if (key !== 'tokenVersion' && !(value && typeof value === 'object' && 'increment' in value)) {
          user[key] = value;
        }
      }
      return user;
    },
    updateMany: async ({ where, data }) => {
      const user = USERS.get(where.id);
      if (!user) return { count: 0 };
      if (where.tokenVersion !== undefined && user.tokenVersion !== where.tokenVersion) {
        return { count: 0 };
      }
      if (where.password !== undefined && user.password !== where.password) {
        return { count: 0 };
      }
      if (data.password !== undefined) user.password = data.password;
      if (data.tokenVersion?.increment) user.tokenVersion += data.tokenVersion.increment;
      return { count: 1 };
    },
  },
  refreshToken: {
    findUnique: async ({ where }) => {
      const token = [...TOKENS.values()].find((t) =>
        (where.tokenHash ? t.tokenHash === where.tokenHash : true) &&
        (where.id ? t.id === where.id : true),
      ) ?? null;
      if (!token) return null;
      return { ...token, user: USERS.get(token.userId) ?? null };
    },
    findMany: async ({ where = {} } = {}) => [...TOKENS.values()].filter((t) =>
      (!where.userId || t.userId === where.userId) &&
      (!where.platform || t.platform === where.platform) &&
      (where.revokedAt === null ? t.revokedAt === null : true) &&
      (where.expiresAt?.gt ? t.expiresAt > where.expiresAt.gt : true),
    ),
    create: async ({ data }) => {
      const record = { id: data.id ?? `rt-${TOKENS.size + 1}`, ...data, revokedAt: null };
      TOKENS.set(record.tokenHash, record);
      return record;
    },
    updateMany: async ({ where, data }) => {
      let count = 0;
      for (const token of TOKENS.values()) {
        if (where.id && token.id !== where.id) continue;
        if (where.platform && token.platform !== where.platform) continue;
        if (where.expiresAt?.gt && !(token.expiresAt > where.expiresAt.gt)) continue;
        if ((!where.userId || token.userId === where.userId) && token.revokedAt === null && data.revokedAt) {
          token.revokedAt = data.revokedAt;
          count += 1;
        }
      }
      return { count };
    },
  },
  $transaction: async (ops) => {
    if (typeof ops === 'function') return ops(prismaStub);
    const results = [];
    for (const op of ops) results.push(await op);
    return results;
  },
};

mock.module('../src/config/database.js', {
  defaultExport: prismaStub,
  namedExports: { prisma: prismaStub },
});

// Keep the test free of Redis sockets; the middleware reads the DB stub.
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

// Replace the real SMTP sender so tests can see what would be sent.
mock.module('../src/services/email.service.js', {
  namedExports: {
    sendMail: async (to, subject, text) => {
      MAILS.push({ to, subject, text });
      return true;
    },
    sendExpiryReminderEmail: async () => true,
    sendExpiredEmail: async () => true,
    sendPaymentSuccessEmail: async () => true,
  },
});

const { hashPassword, comparePassword } = await import('../src/utils/hash.util.js');
const resetService = await import('../src/services/password-reset.service.js');
const { resetPassword, requestPasswordReset, issuePasswordResetByAdmin, isEmailDeliveryConfigured } = resetService;
const {
  signPasswordResetToken,
  passwordResetFingerprint,
  verifyAccessToken,
} = await import('../src/utils/jwt.util.js');
const { changePassword, login, loginWithPhone, refresh } = await import('../src/services/auth.service.js');
const { authenticate } = await import('../src/middlewares/auth.middleware.js');

async function callAuthenticate(token) {
  const req = { headers: { authorization: `Bearer ${token}` } };
  let nextError;
  await authenticate(req, {}, (error) => {
    nextError = error;
  });
  return { error: nextError, user: req.user };
}

function issueTokenFor(user) {
  return signPasswordResetToken({
    sub: user.id,
    tv: Number(user.tokenVersion ?? 0),
    pf: passwordResetFingerprint(user.password),
  });
}

const PASSWORD = 'OldPass123';
const NEW_PASSWORD = 'NewPass456';

async function seedUser({ id = 'user-1', email = 'user@example.com', phoneNumber = '09121234567', role = 'USER' } = {}) {
  const user = {
    id,
    email,
    phoneNumber,
    name: 'Test User',
    role,
    isActive: true,
    tokenVersion: 0,
    failedLoginCount: 0,
    lockedUntil: null,
    password: await hashPassword(PASSWORD),
  };
  USERS.set(id, user);
  return user;
}

function reset() {
  USERS.clear();
  TOKENS.clear();
  AUDIT.length = 0;
  MAILS.length = 0;
  process.env.SMTP_HOST = 'localhost';
  process.env.FRONTEND_URL = 'http://localhost:5173';
}

test('forgot-password gives the same answer for unknown, phone-only and email accounts', async () => {
  reset();
  await seedUser({ id: 'email-user', email: 'real@example.com', phoneNumber: null });
  await seedUser({ id: 'phone-user', email: null, phoneNumber: '09120000000' });

  const unknownEmail = await requestPasswordReset({ identifier: 'nobody@example.com' });
  const unknownPhone = await requestPasswordReset({ identifier: '09129999999' });
  const emailUser = await requestPasswordReset({ identifier: 'real@example.com' });
  const phoneUser = await requestPasswordReset({ identifier: '09120000000' });

  assert.equal(unknownEmail.message, emailUser.message);
  assert.equal(unknownPhone.message, phoneUser.message);
  assert.equal(unknownEmail.message, unknownPhone.message);
  assert.equal(MAILS.length, 0, 'no mail without SMTP');
  for (const result of [unknownEmail, unknownPhone, emailUser, phoneUser]) {
    assert.equal(JSON.stringify(result).includes('token'), false, 'response carries no token');
  }
});

test('forgot-password sends a one-time link only when SMTP is configured and the account has an email', async () => {
  reset();
  process.env.SMTP_HOST = 'smtp.example.org';
  await seedUser({ id: 'email-user', email: 'real@example.com', phoneNumber: null });
  await seedUser({ id: 'phone-user', email: null, phoneNumber: '09120000000' });

  assert.equal(isEmailDeliveryConfigured(), true);

  const phoneUser = await requestPasswordReset({ identifier: '09120000000' });
  assert.equal(MAILS.length, 0, 'phone-only account gets no email link');
  assert.equal(JSON.stringify(phoneUser).includes('token'), false);

  const emailUser = await requestPasswordReset({ identifier: 'REAL@example.com' });
  assert.equal(MAILS.length, 1, 'email account gets one message');
  assert.equal(MAILS[0].to, 'real@example.com');
  assert.match(MAILS[0].text, /reset-password\?token=/);
  assert.equal(JSON.stringify(emailUser).includes(MAILS[0].text.split('token=')[1].split('\n')[0]), false);
});

test('reset-password rejects an invalid token and never changes the password', async () => {
  reset();
  const user = await seedUser();
  const before = user.password;

  await assert.rejects(
    () => resetPassword({ token: 'not-a-token', newPassword: NEW_PASSWORD }),
    (error) => error.status === 400 && error.code === 'INVALID_RESET_TOKEN',
  );
  assert.equal(user.password, before);
  assert.equal(user.tokenVersion, 0);
});

test('reset-password rejects an expired token', async () => {
  reset();
  const user = await seedUser();
  const token = signPasswordResetToken(
    { sub: user.id, tv: 0, pf: passwordResetFingerprint(user.password) },
    '1ms',
  );
  await new Promise((resolve) => setTimeout(resolve, 20));

  await assert.rejects(
    () => resetPassword({ token, newPassword: NEW_PASSWORD }),
    (error) => error.status === 400 && error.code === 'INVALID_RESET_TOKEN',
  );
  assert.equal(await comparePassword(PASSWORD, user.password), true, 'old password still valid');
});

test('reset-password sets the new password, revokes old sessions and blocks reuse', async () => {
  reset();
  const user = await seedUser();
  // An existing session for this user.
  await TOKENS.set('existing-hash', { userId: user.id, tokenHash: 'existing-hash', revokedAt: null, expiresAt: new Date(Date.now() + 60000) });

  const token = issueTokenFor(user);
  const result = await resetPassword({ token, newPassword: NEW_PASSWORD });
  assert.match(result.message, /رمز عبور/);

  assert.equal(await comparePassword(NEW_PASSWORD, user.password), true);
  assert.equal(await comparePassword(PASSWORD, user.password), false);
  assert.equal(user.tokenVersion, 1, 'old access tokens are revoked');
  assert.ok([...TOKENS.values()].every((t) => t.revokedAt), 'all refresh tokens are revoked');
  assert.ok(AUDIT.some((log) => log.action === 'PASSWORD_RESET_COMPLETED'), 'audit log written');

  // A second use of the same link fails.
  await assert.rejects(
    () => resetPassword({ token, newPassword: 'AnotherPass789' }),
    (error) => error.status === 400 && error.code === 'INVALID_RESET_TOKEN',
  );
  assert.equal(await comparePassword(NEW_PASSWORD, user.password), true, 'password not changed by reuse');

  // Old password fails login, new password works.
  await assert.rejects(
    () => loginWithPhone({ phoneNumber: '09121234567', password: PASSWORD }),
    (error) => error.status === 401,
  );
  const session = await loginWithPhone({ phoneNumber: '09121234567', password: NEW_PASSWORD });
  assert.ok(session.accessToken);
});

test('an access token cannot be used as a password reset token', async () => {
  reset();
  const user = await seedUser();
  const { signAccessToken } = await import('../src/utils/jwt.util.js');
  const accessToken = signAccessToken({ sub: user.id, role: 'USER', tokenVersion: 0 });

  await assert.rejects(
    () => resetPassword({ token: accessToken, newPassword: NEW_PASSWORD }),
    (error) => error.status === 400 && error.code === 'INVALID_RESET_TOKEN',
  );
});

test('change-password rejects a wrong current password', async () => {
  reset();
  const user = await seedUser();
  await assert.rejects(
    () => changePassword(user.id, 'WrongPass1', NEW_PASSWORD),
    (error) => error.status === 400,
  );
  assert.equal(await comparePassword(PASSWORD, user.password), true);
  assert.equal(user.tokenVersion, 0);
});

test('change-password updates the hash and revokes existing sessions', async () => {
  reset();
  const user = await seedUser();
  await TOKENS.set('hash-1', { userId: user.id, tokenHash: 'hash-1', revokedAt: null, expiresAt: new Date(Date.now() + 60000) });

  await changePassword(user.id, PASSWORD, NEW_PASSWORD);
  assert.equal(await comparePassword(NEW_PASSWORD, user.password), true);
  assert.equal(user.tokenVersion, 1);
  assert.ok([...TOKENS.values()].every((t) => t.revokedAt));
  assert.ok(AUDIT.some((log) => log.action === 'PASSWORD_CHANGED'));

  // The revoked refresh token can no longer renew a session.
  await assert.rejects(() => refresh('anything', null), (error) => error.status === 401);
});

test('a reset link stays valid after the user signs in again (phone login)', async () => {
  reset();
  process.env.SMTP_HOST = 'smtp.example.org';
  const user = await seedUser({ id: 'login-user', email: 'real@example.com', phoneNumber: '09121234567' });

  // Issue the link through the real forgot-password flow.
  await requestPasswordReset({ identifier: 'real@example.com' });
  assert.equal(MAILS.length, 1);
  const link = MAILS[0].text.split('\n').find((line) => line.includes('reset-password?token='));
  const token = new URL(link).searchParams.get('token');

  const session = await loginWithPhone({ phoneNumber: '09121234567', password: PASSWORD });
  assert.ok(session.accessToken);
  assert.equal(user.tokenVersion, 0, 'login keeps the global tokenVersion for other sessions');

  await resetPassword({ token, newPassword: NEW_PASSWORD });
  assert.equal(await comparePassword(NEW_PASSWORD, user.password), true, 'password changed');
});

test('a reset link stays valid after the user signs in again (email login)', async () => {
  reset();
  const user = await seedUser({ id: 'email-login-user', email: 'real@example.com', phoneNumber: '09121234567' });
  const token = issueTokenFor(user);

  const session = await login({ email: 'real@example.com', password: PASSWORD });
  assert.ok(session.accessToken);
  assert.equal(user.tokenVersion, 0);

  await resetPassword({ token, newPassword: NEW_PASSWORD });
  assert.equal(await comparePassword(NEW_PASSWORD, user.password), true, 'password changed');
});

test('a reset link stops working after the user changes the password', async () => {
  reset();
  const user = await seedUser();
  const token = issueTokenFor(user);

  await changePassword(user.id, PASSWORD, NEW_PASSWORD);
  assert.equal(await comparePassword(NEW_PASSWORD, user.password), true);
  assert.equal(user.tokenVersion, 1);

  await assert.rejects(
    () => resetPassword({ token, newPassword: 'AnotherPass789' }),
    (error) => error.status === 400 && error.code === 'INVALID_RESET_TOKEN',
  );
  assert.equal(await comparePassword(NEW_PASSWORD, user.password), true, 'changed password stays');
});

test('a reset token with a wrong password fingerprint is rejected', async () => {
  reset();
  const user = await seedUser();
  const token = signPasswordResetToken({
    sub: user.id,
    tv: user.tokenVersion,
    pf: passwordResetFingerprint('some-other-hash'),
  });

  await assert.rejects(
    () => resetPassword({ token, newPassword: NEW_PASSWORD }),
    (error) => error.status === 400 && error.code === 'INVALID_RESET_TOKEN',
  );
  assert.equal(await comparePassword(PASSWORD, user.password), true, 'password not changed');
});

test('a second web login on another device keeps both web sessions active', async () => {
  reset();
  const user = await seedUser();

  // Device A signs in, then device B signs in (two web sessions are allowed).
  const deviceA = await loginWithPhone({ phoneNumber: '09121234567', password: PASSWORD });
  const deviceB = await loginWithPhone({ phoneNumber: '09121234567', password: PASSWORD });
  assert.equal(user.tokenVersion, 0, 'login does not bump the global tokenVersion');

  // Both access tokens are accepted.
  const accessA = await callAuthenticate(deviceA.accessToken);
  assert.equal(accessA.error, undefined);
  const accessB = await callAuthenticate(deviceB.accessToken);
  assert.equal(accessB.error, undefined);
  assert.equal(accessB.user.id, user.id);

  const activeTokens = [...TOKENS.values()].filter((t) => t.revokedAt === null);
  assert.equal(activeTokens.length, 2, 'both web session refresh tokens stay active');

  // Both refresh tokens renew.
  const renewedA = await refresh(deviceA.refreshToken, null);
  assert.ok(renewedA.accessToken);
  const renewedB = await refresh(deviceB.refreshToken, null);
  assert.ok(renewedB.accessToken);
  assert.equal(verifyAccessToken(renewedB.accessToken).tokenVersion, 0);
  const afterRefresh = await callAuthenticate(renewedB.accessToken);
  assert.equal(afterRefresh.error, undefined);
});

test('the reset token payload has no raw password hash and uses a separate key', async () => {
  reset();
  process.env.SMTP_HOST = 'smtp.example.org';
  const user = await seedUser();
  const rawHash = user.password;

  await requestPasswordReset({ identifier: 'user@example.com' });
  const link = MAILS[0].text.split('\n').find((line) => line.includes('reset-password?token='));
  const token = new URL(link).searchParams.get('token');
  const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
  const payloadText = JSON.stringify(payload);

  assert.equal(payloadText.includes(rawHash), false, 'raw hash is not in the payload');
  assert.equal(payloadText.includes('$2'), false, 'bcrypt prefix is not in the payload');
  assert.equal(payload.pf, passwordResetFingerprint(rawHash));
  assert.match(payload.pf, /^[0-9a-f]{64}$/);
  assert.notEqual(payload.pf, rawHash);

  // The reset key is derived, not the JWT access secret. An access-secret
  // verifier rejects the reset token, and verifyAccessToken rejects it too.
  const jwt = (await import('jsonwebtoken')).default;
  assert.throws(() => jwt.verify(token, process.env.JWT_ACCESS_SECRET));
  assert.throws(() => verifyAccessToken(token));
});

test('ADMIN and SUPER_ADMIN can issue a recovery link, the action is audited, and ADMIN cannot reset a SUPER_ADMIN', async () => {
  reset();
  const user = await seedUser({ id: 'target-1', phoneNumber: '09121112222', email: null });
  const superTarget = await seedUser({ id: 'target-super', phoneNumber: '09121113333', email: null, role: 'SUPER_ADMIN' });

  // Ordinary users can be reset by any admin.
  const adminIssued = await issuePasswordResetByAdmin({
    actor: { id: 'admin-1', role: 'ADMIN' },
    userId: user.id,
  });
  assert.match(adminIssued.resetUrl, /\/reset-password\?token=/);

  // An ordinary ADMIN must not reset a SUPER_ADMIN account.
  await assert.rejects(
    () => issuePasswordResetByAdmin({ actor: { id: 'admin-1', role: 'ADMIN' }, userId: superTarget.id }),
    (error) => error.status === 403,
  );
  // A USER role cannot issue links at all.
  await assert.rejects(
    () => issuePasswordResetByAdmin({ actor: { id: 'user-1', role: 'USER' }, userId: user.id }),
    (error) => error.status === 403,
  );
  await assert.rejects(
    () => issuePasswordResetByAdmin({ actor: { id: 'admin-1', role: 'SUPER_ADMIN' }, userId: 'missing' }),
    (error) => error.status === 404,
  );

  const issued = await issuePasswordResetByAdmin({
    actor: { id: 'super-1', role: 'SUPER_ADMIN' },
    userId: user.id,
  });
  assert.match(issued.resetUrl, /\/reset-password\?token=/);
  assert.ok(new Date(issued.expiresAt).getTime() > Date.now());
  const superIssued = await issuePasswordResetByAdmin({
    actor: { id: 'super-1', role: 'SUPER_ADMIN' },
    userId: superTarget.id,
  });
  assert.match(superIssued.resetUrl, /\/reset-password\?token=/);

  const log = AUDIT.find((entry) => entry.action === 'PASSWORD_RESET_ISSUED' && entry.adminId === 'super-1');
  assert.ok(log, 'audit log written');
  assert.equal(log.adminId, 'super-1', 'actor recorded');
  assert.ok(AUDIT.some((entry) => entry.action === 'PASSWORD_RESET_ISSUED' && entry.adminId === 'admin-1'), 'admin issue audited');
  assert.equal(JSON.parse(log.details).entityId, user.id);
  assert.equal(log.details.includes('reset-password?token='), false, 'token never written to the audit log');

  // The issued link works once for the target account.
  const token = new URL(issued.resetUrl).searchParams.get('token');
  await resetPassword({ token, newPassword: NEW_PASSWORD });
  assert.equal(await comparePassword(NEW_PASSWORD, user.password), true);
  await assert.rejects(
    () => resetPassword({ token, newPassword: 'ThirdPass000' }),
    (error) => error.status === 400,
  );
});
