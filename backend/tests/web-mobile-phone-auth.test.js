import test, { mock } from 'node:test';
import { hashPassword } from '../src/utils/hash.util.js';
import assert from 'node:assert/strict';

// Exercises the shared phone flow from the service layer, the same code both the
// mobile (/api/v1/auth/phone) and the web (/api/auth/phone) handlers call.
// The mocked prisma keeps this deterministic without a database.
const USERS = new Map(); // phone -> user record
const TOKENS = new Map(); // tokenHash -> token record

const unusedHmac = (phone) => `phonehash:${String(phone)}`;

const prismaStub = {
  user: {
    findUnique: async ({ where }) => {
      if (where.email) {
        return [...USERS.values()].find((u) => u.email === where.email) ?? null;
      }
      if (where.phoneNumber) {
        return USERS.get(where.phoneNumber) ?? null;
      }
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
        isActive: true,
        tokenVersion: 0,
        failedLoginCount: 0,
        lockedUntil: null,
      };
      for (const [phone, existing] of USERS) {
        if (phone === record.phoneNumber || existing.phoneHash === record.phoneHash) {
          const err = new Error('duplicate');
          err.code = 'P2002';
          throw err;
        }
      }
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
      [...TOKENS.values()].find((t) =>
        (where.tokenHash ? t.tokenHash === where.tokenHash : true) &&
        (where.id ? t.id === where.id : true),
      ) ?? null,
    findMany: async ({ where }) =>
      [...TOKENS.values()].filter((t) =>
        (!where.userId || t.userId === where.userId) &&
        (!where.platform || t.platform === where.platform) &&
        (where.revokedAt === null ? t.revokedAt === null : true) &&
        (where.expiresAt?.gt ? t.expiresAt > where.expiresAt.gt : true),
      ),
    create: async ({ data }) => {
      const record = { ...data, id: data.id ?? `tok-${TOKENS.size + 1}`, revokedAt: null, userId: data.userId };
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
          (where.revokedAt === null ? token.revokedAt === null : true) &&
          (where.expiresAt ? token.expiresAt > where.expiresAt.gt : true);
        if (match && data.revokedAt) {
          token.revokedAt = data.revokedAt;
          count += 1;
        }
      }
      return { count };
    },
  },
  $transaction: async (ops) => {
    if (typeof ops === 'function') return ops({ user: prismaStub.user, refreshToken: prismaStub.refreshToken });
    const results = [];
    for (const op of ops) results.push(await op);
    return results;
  },
};

mock.module('../src/config/database.js', {
  defaultExport: prismaStub,
  namedExports: { prisma: prismaStub },
});

const {
  registerWithPhone,
  loginWithPhone,
  phoneLoginOrRegister,
  normalizePhoneNumber,
} = await import('../src/services/auth.service.js');

const PASSWORD = 'Passw0rd';

function reset() {
  USERS.clear();
  TOKENS.clear();
}

function session(result) {
  assert.ok(result.accessToken, 'access token issued');
  assert.ok(result.refreshToken, 'refresh token issued');
  assert.ok(result.user.phoneNumber, 'user carries the phone number');
  assert.equal(result.user.password, undefined, 'password is never returned');
  return result;
}

test('normalizes every common phone format to the canonical form', () => {
  for (const raw of ['09121234567', '+989121234567', '00989121234567']) {
    const normalized = normalizePhoneNumber(raw);
    assert.match(normalized, /^09\d{9}$/, raw);
  }
});

test('a phone number is rejected when it is not mobile-shaped', async () => {
  reset();
  await assert.rejects(
    () => phoneLoginOrRegister({ phoneNumber: '12345', password: PASSWORD, mode: 'auto' }, null),
    (error) => error.status === 400 && error.code === 'VALIDATION_ERROR',
  );
  assert.equal(USERS.size, 0);
});

test('web phone sign-in creates and logs in an account', async () => {
  reset();
  const created = await phoneLoginOrRegister(
    { phoneNumber: '09121234567', password: PASSWORD, mode: 'auto' },
    null,
  );
  assert.equal(created.isNewUser, true);
  assert.equal(created.user.phoneNumber, '09121234567');
  assert.equal(created.user.email, null, 'phone account has no email');
  session(created);

  // A later sign-in with the same number reuses the account, it does not create
  // a second one.
  const second = await phoneLoginOrRegister(
    { phoneNumber: '+989121234567', password: PASSWORD, mode: 'login' },
    null,
  );
  assert.equal(second.isNewUser, false);
  assert.equal(second.user.id, created.user.id);
});

test('a duplicate phone number is rejected with 409 and no second account', async () => {
  reset();
  await phoneLoginOrRegister({ phoneNumber: '09121234567', password: PASSWORD, mode: 'auto' }, null);

  await assert.rejects(
    () => phoneLoginOrRegister({ phoneNumber: '09121234567', password: 'Other123', mode: 'register' }, null),
    (error) => error.status === 409 && error.code === 'CONFLICT',
  );

  assert.equal([...USERS.values()].filter((u) => u.phoneNumber === '09121234567').length, 1);
});

test('a wrong password is rejected for an existing account', async () => {
  reset();
  await phoneLoginOrRegister({ phoneNumber: '09121234567', password: PASSWORD, mode: 'auto' }, null);

  await assert.rejects(
    () => loginWithPhone({ phoneNumber: '09121234567', password: 'WrongPass1' }, null),
    (error) => error.status === 401 && error.code === 'UNAUTHORIZED',
  );
});

test('mode login refuses an unknown number instead of creating one', async () => {
  reset();
  await assert.rejects(
    () => phoneLoginOrRegister({ phoneNumber: '09121234567', password: PASSWORD, mode: 'login' }, null),
    (error) => error.status === 401 && error.code === 'UNAUTHORIZED',
  );
  assert.equal(USERS.size, 0);
});

test('logout revokes the session so the refresh token stops working', async () => {
  reset();
  const { refresh, logout } = await import('../src/services/auth.service.js');
  const sessionData = session(
    await phoneLoginOrRegister({ phoneNumber: '09121234567', password: PASSWORD, mode: 'auto' }, null),
  );

  await logout(sessionData.refreshToken);

  await assert.rejects(
    () => refresh(sessionData.refreshToken, null),
    (error) => error.status === 401 && error.code === 'UNAUTHORIZED',
  );
});

test('a legacy email-only account still signs in with email and a phone account with a phone', async () => {
  reset();
  const emailAccount = await prismaStub.user.create({
    data: {
      email: 'legacy@example.com',
      phoneNumber: null,
      password: await hashPassword('OldPass123'),
      name: 'Old User',
      role: 'USER',
    },
  });
  assert.equal(emailAccount.email, 'legacy@example.com');
  assert.equal(emailAccount.phoneNumber, null);

  // A phone login with a number that has no account must fail, and must not
  // fall back to the email login.
  const emailLogin = await loginWithPhone(
    { phoneNumber: '+9809120000000', password: PASSWORD },
    null,
  ).catch(() => null);
  assert.equal(emailLogin, null);

  const { login } = await import('../src/services/auth.service.js');
  const emailResult = await login({ email: 'legacy@example.com', password: 'OldPass123' }, null);
  assert.equal(emailResult.user.id, emailAccount.id);
  assert.equal(emailResult.user.phoneNumber, null);

  // The phone account created above is a different account, by phone number.
  const phoneAccount = await phoneLoginOrRegister(
    { phoneNumber: '09121234567', password: PASSWORD, mode: 'auto' },
    null,
  );
  assert.notEqual(phoneAccount.user.id, emailAccount.id);
});

// The legacy account below is created through a stub, so the test hashes its// password with the project bcrypt helper the way register() does.
