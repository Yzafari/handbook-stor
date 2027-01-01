import prisma from '../config/database.js';
import { randomUUID } from 'node:crypto';
import { hashPassword, comparePassword, encrypt, hashPhone } from '../utils/hash.util.js';

import {
  signAccessToken,
  generateRefreshToken,
  hashToken,
} from '../utils/jwt.util.js';

import { AppError } from '../utils/response.util.js';
import { logEvent } from './audit.service.js';
import { createNotification } from './notification.service.js';
import { deleteCachedJson } from './cache/redis-cache.js';
import { AUDIT_ACTIONS, AUTH } from '../config/constants.js';
import { parseUserAgent } from '../utils/user-agent.util.js';
import { newTrialFields } from './subscription-status.service.js';
import { applySessionPolicy, sessionPlatformOf } from './session-policy.service.js';
import { hashSecurityAnswer } from '../utils/securityAnswer.util.js';
import { recordLoginAttempt } from './loginAttempt.service.js';

// SESSION POLICY: one phone + up to two web sessions per account.
// A new phone login revokes only the old phone refresh tokens. A web login
// keeps the phone session and the other web session; it is rejected with
// DEVICE_LIMIT_REACHED when two web sessions are already active. Global
// tokenVersion bumps are kept for security actions (password change, admin
// reset) and revoke every session. Logout revokes only the presented token.

// Reuse of a token rotated within this window is treated as a benign race
// (e.g. two tabs refreshing at once) and does not revoke every session.
const REUSE_WINDOW_MS = 10_000;

/** Read device data for the session row from the request. */
function sessionDeviceData(req, fallback = {}) {
  const userAgent = req?.headers?.['user-agent'] ?? fallback.userAgent ?? null;
  const parsed = parseUserAgent(userAgent);
  const deviceId = req?.body?.deviceId ?? req?.headers?.['x-device-id'] ?? fallback.deviceId ?? null;
  return {
    ip: req?.ip ?? fallback.ip ?? null,
    userAgent: userAgent ? String(userAgent).slice(0, 2000) : null,
    deviceId: deviceId ? String(deviceId).slice(0, 128) : null,
    deviceModel: parsed.deviceModel ?? fallback.deviceModel ?? null,
    deviceType: parsed.platform ?? fallback.deviceType ?? 'unknown',
    os: parsed.os ?? fallback.os ?? null,
    browser: parsed.browser ?? fallback.browser ?? null,
  };
}

// Dummy hash for timing protection when the account does not exist.
// It is produced once with the same cost factor as real passwords, so a login
// attempt for an unknown email costs the same as a wrong password. A hardcoded
// hash with a different cost would leak timing information about valid emails.
let dummyHashPromise = null;
function getDummyHash() {
  dummyHashPromise ??= hashPassword('timing-protection-dummy-password');
  return dummyHashPromise;
}

/** Convert Prisma user into a safe public user object.
 *
 * IMPORTANT:
 * This function MUST NOT be async.
 * Returning a Promise here caused Express JSON serialization
 * to produce an empty user object: {}.
 */
export function toPublicUser(dbUser) {
  if (!dbUser) return null;

  return {
    id: dbUser.id,
    email: dbUser.email ?? null,
    phoneNumber: dbUser.phoneNumber ?? null,
    name: dbUser.name,
    fullName: dbUser.name,
    role: dbUser.role,
    jobRole: dbUser.jobRole ?? null,
    province: dbUser.province ?? null,
    chatAlias: dbUser.chatAlias ?? null,
    avatarUrl: dbUser.avatarUrl ?? null,
    securityQuestion: dbUser.securityQuestion ?? null,
    createdAt: dbUser.createdAt,
  };
}

/** Register a new user. Email is optional when a phone number is provided. */
export async function register(data) {
  const phone = data.phone || data.phoneNumber;
  const email = (typeof data.email === 'string' && data.email.trim()) ? data.email.trim().toLowerCase() : null;

  // Phone-based registration (preferred): account keyed by phone number.
  if (phone) {
    const normalized = normalizePhoneNumber(phone);
    const existingByPhone = await prisma.user.findUnique({ where: { phoneNumber: normalized } });
    if (existingByPhone) {
      throw new AppError(409, 'CONFLICT', 'این شماره موبایل قبلا ثبت شده است');
    }
    if (email) {
      const existingByEmail = await prisma.user.findUnique({ where: { email } });
      if (existingByEmail) {
        throw new AppError(409, 'CONFLICT', 'این ایمیل قبلا ثبت شده است');
      }
    }
    const passwordHash = await hashPassword(data.password || data.passwordHash);
    const user = await prisma.user.create({
      data: {
        phoneNumber: normalized,
        email,
        password: passwordHash,
        name: data.fullName || data.name || 'کاربر جدید',
        jobRole: data.jobRole ?? null,
        province: data.province ?? null,
        phoneEncrypted: encrypt(normalized),
        phoneHash: hashPhone(normalized),
        role: 'USER',
        securityQuestion: typeof data.securityQuestion === 'string' && data.securityQuestion.trim() ? data.securityQuestion.trim() : null,
        securityAnswerHash: typeof data.securityAnswer === 'string' && data.securityAnswer.trim() ? hashSecurityAnswer(data.securityAnswer) : null,
        ...newTrialFields(),
      },
    });
    await logEvent({ action: AUDIT_ACTIONS.REGISTER, entity: 'User', entityId: user.id });
    return toPublicUser(user);
  }

  // Legacy email-based registration (email required when no phone).
  if (!email) {
    throw new AppError(400, 'VALIDATION_ERROR', 'شماره موبایل یا ایمیل الزامی است');
  }
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw new AppError(409, 'CONFLICT', 'این ایمیل قبلا ثبت شده است');
  }
  const passwordHash = await hashPassword(data.password || data.passwordHash);
  const user = await prisma.user.create({
    data: {
      email,
      password: passwordHash,
      name: data.fullName || data.name || 'کاربر جدید',
      jobRole: data.jobRole ?? null,
      province: data.province ?? null,
      phoneEncrypted: null,
      role: 'USER',
      securityQuestion: typeof data.securityQuestion === 'string' && data.securityQuestion.trim() ? data.securityQuestion.trim() : null,
      securityAnswerHash: typeof data.securityAnswer === 'string' && data.securityAnswer.trim() ? hashSecurityAnswer(data.securityAnswer) : null,
      ...newTrialFields(),
    },
  });
  await logEvent({ action: AUDIT_ACTIONS.REGISTER, entity: 'User', entityId: user.id });
  return toPublicUser(user);
}

/** Login. */
export async function login({ email, password, platform }, req = null) {
  const loginPlatform = normalizePlatform(platform ?? req?.body?.platform ?? req?.platform);
  const user = await prisma.user.findUnique({
    where: { email },
  });

  const now = new Date();

  // Timing protection: perform a dummy hash comparison for unknown accounts.
  const isValid = user
    ? await comparePassword(password, user.password)
    : await comparePassword(password, await getDummyHash());

  // The lock is checked only after the password comparison, so a locked account
  // costs the same as a wrong password and returns the same generic 401.
  if (user?.lockedUntil && user.lockedUntil > now) {
    throw new AppError(401, 'UNAUTHORIZED', 'ایمیل یا رمز عبور اشتباه است');
  }

  // A previous lock has expired: start a fresh failure window.
  if (user?.lockedUntil && user.lockedUntil <= now) {
    await prisma.user.update({
      where: { id: user.id },
      data: { failedLoginCount: 0, lockedUntil: null },
    });
    user.failedLoginCount = 0;
    user.lockedUntil = null;
  }

  if (!user || !isValid || user.isActive === false) {
    if (user && user.isActive !== false) {
      const updated = await prisma.user.update({
        where: { id: user.id },
        data: { failedLoginCount: { increment: 1 } },
        select: { failedLoginCount: true },
      });
      if (updated.failedLoginCount >= AUTH.MAX_FAILED) {
        await prisma.user.update({
          where: { id: user.id },
          data: { lockedUntil: new Date(Date.now() + AUTH.LOCK_MINUTES * 60000) },
        });
      }
      await logEvent({ userId: user.id, action: AUDIT_ACTIONS.LOGIN_FAILED });
    }
    throw new AppError(401, 'UNAUTHORIZED', 'ایمیل یا رمز عبور اشتباه است');
  }

  return createSession({ user, platform: loginPlatform, req });
}

/**
 * Create a new session after the credentials are verified.
 * Last login wins: all active sessions of this user are revoked inside the
 * same transaction, then the new refresh token is created and tokenVersion is
 * increased, so every older access token fails in the auth middleware.
 */
async function createSession({ user, platform, req }) {
  const sessionPlatform = sessionPlatformOf(platform);
  const { token: refreshToken, tokenHash, expiresAt } = generateRefreshToken();
  const now = new Date();
  const device = sessionDeviceData(req);

  // Lock the user row first so concurrent sign-ins for the same account run
  // one after the other and both see the same active-session count.
  const created = await prisma.$transaction(async (tx) => {
    const locked = await tx.user.update({
      where: { id: user.id },
      data: {
        failedLoginCount: 0,
        lockedUntil: null,
        lastLoginAt: now,
      },
      select: { tokenVersion: true },
    });

    await applySessionPolicy(tx, {
      userId: user.id,
      platform: sessionPlatform,
      deviceId: device.deviceId,
      now,
    });

    const session = await tx.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash,
        platform: sessionPlatform,
        tokenVersion: locked.tokenVersion,
        expiresAt,
        lastActivityAt: now,
        ...device,
      },
      select: { id: true },
    });

    return { tokenVersion: locked.tokenVersion, sessionId: session.id };
  });

  const nextTokenVersion = Number(created?.tokenVersion ?? user.tokenVersion ?? 0);
  user.tokenVersion = nextTokenVersion;
  // Clear the auth cache so role/status changes show up immediately.
  await deleteCachedJson(`auth:user:${user.id}`);
  const accessToken = signAccessToken({
    sub: user.id,
    role: user.role,
    jobRole: user.jobRole ?? null,
    tokenVersion: nextTokenVersion,
    sid: created.sessionId,
  });

  await logEvent({
    userId: user.id,
    action: AUDIT_ACTIONS.LOGIN_SUCCESS,
  });

  return {
    accessToken,
    refreshToken,
    user: toPublicUser(user),
  };
}

/** Refresh access token. */
export async function refresh(oldRefreshToken, req) {
  if (!oldRefreshToken) {
    throw new AppError(
      401,
      'UNAUTHORIZED',
      'توکن یافت نشد'
    );
  }

  const tokenHash = hashToken(oldRefreshToken);

  const storedToken = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  // Defense in depth: a refresh token carries the session version it was
  // issued with. If a revoke was missed in a race, a version bump (new login,
  // admin reset, password change) still rejects the token here.
  if (
    storedToken &&
    !storedToken.revokedAt &&
    storedToken.user &&
    Number(storedToken.tokenVersion ?? 0) !== Number(storedToken.user.tokenVersion ?? 0)
  ) {
    await prisma.refreshToken.updateMany({
      where: { id: storedToken.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    throw new AppError(401, 'UNAUTHORIZED', 'توکن نامعتبر است');
  }

  if (
    !storedToken ||
    storedToken.user?.isActive === false ||
    storedToken.revokedAt ||
    storedToken.expiresAt < new Date()
  ) {
    if (storedToken && storedToken.revokedAt) {
      const sinceRevokedMs = Date.now() - new Date(storedToken.revokedAt).getTime();

      // A revoked token is always rejected. Do not revoke other sessions here:
      // an old phone token that was replaced by a newer phone login must never
      // sign out the new phone session or any web session. Suspicious reuse is
      // still recorded for the audit log.
      if (sinceRevokedMs > REUSE_WINDOW_MS) {
        await logEvent({
          userId: storedToken.userId,
          action: AUDIT_ACTIONS.TOKEN_REUSE_DETECTED,
          req,
        });
      }
    }

    throw new AppError(
      401,
      'UNAUTHORIZED',
      'توکن نامعتبر است'
    );
  }

  const {
    token: newRefreshToken,
    tokenHash: newHash,
    expiresAt,
  } = generateRefreshToken();

  const device = sessionDeviceData(req, storedToken);
  const rotatedSessionId = await prisma.$transaction(async (tx) => {
    const now = new Date();
    const claimed = await tx.refreshToken.updateMany({
      where: { id: storedToken.id, revokedAt: null, expiresAt: { gt: now } },
      data: { revokedAt: now },
    });
    if (claimed.count !== 1) {
      // Another request rotated (or revoked) this token first. This is a benign
      // concurrent refresh, not token theft: leave the winner's tokens intact and
      // let this caller fail with a plain 401.
      return null;
    }
    const next = await tx.refreshToken.create({
      data: {
        userId: storedToken.userId,
        tokenHash: newHash,
        platform: storedToken.platform || 'WEB',
        tokenVersion: storedToken.tokenVersion ?? storedToken.user?.tokenVersion ?? 0,
        expiresAt,
        lastActivityAt: now,
        ...device,
      },
    });
    return next?.id ?? storedToken.id;
  });
  if (!rotatedSessionId) throw new AppError(401, 'UNAUTHORIZED', 'توکن قبلاً استفاده یا باطل شده است');

  const accessToken = signAccessToken({
    sub: storedToken.user.id,
    role: storedToken.user.role,
    jobRole: storedToken.user.jobRole ?? null,
    tokenVersion: storedToken.user.tokenVersion ?? 0,
    sid: rotatedSessionId,
  });

  await logEvent({
    userId: storedToken.userId,
    action: AUDIT_ACTIONS.TOKEN_REFRESH,
    req,
  });

  return {
    accessToken,
    refreshToken: newRefreshToken,
    user: toPublicUser(storedToken.user),
  };
}

/** Logout. Revokes only the presented refresh token (its own session). */
export async function logout(refreshToken) {
  if (!refreshToken) return;
  // Last login wins: an old session that logs out must never revoke the newer
  // session, even on the same platform. Revoke exactly the token presented.
  await prisma.refreshToken.updateMany({
    where: { tokenHash: hashToken(refreshToken), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

/** Change password. */
export async function changePassword(
  userId,
  currentPassword,
  newPassword,
  req
) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
  });

  if (!user) {
    throw new AppError(
      404,
      'NOT_FOUND',
      'کاربر یافت نشد'
    );
  }

  // Prisma schema column is password, not passwordHash.
  const isValid = await comparePassword(
    currentPassword,
    user.password
  );

  if (!isValid) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'رمز عبور فعلی اشتباه است'
    );
  }

  const newHash = await hashPassword(newPassword);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: {
        password: newHash,
        tokenVersion: { increment: 1 },
      },
    }),

    prisma.refreshToken.updateMany({
      where: {
        userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    }),
  ]);

  await deleteCachedJson(`auth:user:${userId}`);
  await logEvent({
    userId,
    action: AUDIT_ACTIONS.PASSWORD_CHANGED,
    req,
  });

  await createNotification({
    userId,
    type: 'SECURITY',
    title: 'تغییر رمز عبور',
    body: 'رمز عبور شما با موفقیت تغییر کرد.',
  });
}

/** Anonymize user data and revoke all active tokens. */
export async function deleteAccount(userId) {
  const randomHash = await hashPassword(randomUUID());

  await prisma.$transaction(async (tx) => {
    // Revoke all non-revoked refresh tokens
    await tx.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: {
        revokedAt: new Date(),
      },
    });
    // Delete user-generated personal data (no FKs between these models; User
    // is anonymized rather than deleted, so cascades do not run)
    await tx.syncRecord.deleteMany({ where: { userId } });
    await tx.syncOperation.deleteMany({ where: { userId } });
    await tx.calculationHistory.deleteMany({ where: { userId } });
    await tx.notification.deleteMany({ where: { userId } });

    // Anonymize user data — mark as deleted, clear PII
    await tx.user.update({
      where: { id: userId },
      data: {
        email: `deleted+${userId}@deleted.local`,
        phoneNumber: null,
        name: null,
        jobRole: null,
        province: null,
        avatarUrl: null,
        phoneEncrypted: null,
        phoneHash: null,
        password: randomHash,
        isActive: false,
        tokenVersion: { increment: 1 },
      },
    });
  });

  // Runs only after the transaction has committed. A Redis failure must not
  // undo the database changes, so it is logged instead of thrown.
  try {
    await deleteCachedJson(`auth:user:${userId}`);
  } catch (err) {
    console.error(`Failed to invalidate auth cache for user ${userId}:`, err);
  }
}

// ---------------------------------------------------------------------------
// Phone-number accounts (mobile app)
// ---------------------------------------------------------------------------
// The phone number is the login identifier: one phone number owns exactly one
// account. Accounts created here get a cuid() id, which is the UUID that the
// JWT carries and that subscriptions and the panel use.

const PHONE_PATTERN = /^(?:\+98|0098|0)?9\d{9}$/;

export function normalizePlatform(value) {
  return String(value ?? '').toUpperCase() === 'MOBILE' ? 'MOBILE' : 'WEB';
}

/** Normalise a phone number to the canonical 09XXXXXXXXX form. */
export function normalizePhoneNumber(value) {
  const raw = String(value ?? '').replace(/[\s\-()]/g, '');
  if (!PHONE_PATTERN.test(raw)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'شماره موبایل معتبر نیست');
  }
  const national = raw.replace(/^(?:\+98|0098)/, '').replace(/^0/, '');
  return `0${national}`;
}

export async function findUserByPhoneNumber(phoneNumber) {
  const normalized = normalizePhoneNumber(phoneNumber);
  return prisma.user.findUnique({ where: { phoneNumber: normalized } });
}

/** Create the refresh token record and access token for a phone account. */
async function startPhoneSession(user, req, platform = 'WEB') {
  return createSession({ user, platform, req });
}

/** Create a phone account. The caller must handle the conflict case. */
async function createPhoneAccount({ phoneNumber, password, fullName, name, province, jobRole, email, securityQuestion, securityAnswer }) {
  const normalized = normalizePhoneNumber(phoneNumber);
  const passwordHash = await hashPassword(password);

  let user;
  const normalizedEmail = (typeof email === 'string' && email.trim()) ? email.trim().toLowerCase() : null;
  if (normalizedEmail) {
    const emailConflict = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (emailConflict) throw new AppError(409, 'CONFLICT', 'این ایمیل قبلا ثبت شده است');
  }
  try {
    user = await prisma.user.create({
      data: {
        phoneNumber: normalized,
        email: normalizedEmail,
        password: passwordHash,
        name: fullName || name || 'کاربر جدید',
        jobRole: jobRole ?? null,
        province: province ?? null,
        phoneEncrypted: encrypt(normalized),
        phoneHash: hashPhone(normalized),
        role: 'USER',
        securityQuestion: typeof securityQuestion === 'string' && securityQuestion.trim() ? securityQuestion.trim() : null,
        securityAnswerHash: typeof securityAnswer === 'string' && securityAnswer.trim() ? hashSecurityAnswer(securityAnswer) : null,
        ...newTrialFields(),
      },
    });
  } catch (error) {
    if (error?.code === 'P2002') {
      throw new AppError(409, 'CONFLICT', 'این شماره موبایل یا ایمیل قبلا ثبت شده است');
    }
    throw error;
  }

  await logEvent({
    action: AUDIT_ACTIONS.REGISTER,
    entity: 'User',
    entityId: user.id,
  });

  return user;
}

/** Register an account with a phone number and a freely chosen password. */
export async function registerWithPhone(data) {
  const normalized = normalizePhoneNumber(data.phoneNumber);
  const existing = await prisma.user.findUnique({ where: { phoneNumber: normalized } });
  if (existing) {
    throw new AppError(409, 'CONFLICT', 'این شماره موبایل قبلا ثبت شده است');
  }
  const user = await createPhoneAccount(data);
  return toPublicUser(user);
}

/** Sign in with an existing phone number. */
export async function loginWithPhone({ phoneNumber, password, platform }, req = null) {
  const normalized = normalizePhoneNumber(phoneNumber);
  const user = await prisma.user.findUnique({ where: { phoneNumber: normalized } });

  const errorMessage = 'شماره موبایل یا رمز عبور اشتباه است';
  const now = new Date();

  if (user?.lockedUntil && user.lockedUntil > now) {
    throw new AppError(401, 'UNAUTHORIZED', errorMessage);
  }

  if (user?.lockedUntil && user.lockedUntil <= now) {
    await prisma.user.update({
      where: { id: user.id },
      data: { failedLoginCount: 0, lockedUntil: null },
    });
    user.failedLoginCount = 0;
    user.lockedUntil = null;
  }

  const isValid = user
    ? await comparePassword(password, user.password)
    : await comparePassword(password, await getDummyHash());

  if (!user || !isValid || user.isActive === false) {
    if (user && user.isActive !== false) {
      const updated = await prisma.user.update({
        where: { id: user.id },
        data: { failedLoginCount: { increment: 1 } },
        select: { failedLoginCount: true },
      });
      if (updated.failedLoginCount >= AUTH.MAX_FAILED) {
        await prisma.user.update({
          where: { id: user.id },
          data: { lockedUntil: new Date(Date.now() + AUTH.LOCK_MINUTES * 60000) },
        });
      }
      await logEvent({ userId: user.id, action: AUDIT_ACTIONS.LOGIN_FAILED });
    }
    await recordLoginAttempt({
      identifier: normalized,
      phoneNumber: normalized,
      userId: user?.id || null,
      action: 'PHONE_LOGIN_FAILED',
      outcome: 'FAILED',
      reason: user ? 'WRONG_PASSWORD_OR_LOCKED' : 'UNKNOWN_ACCOUNT',
      req,
    });
    throw new AppError(401, 'UNAUTHORIZED', errorMessage);
  }

  return startPhoneSession(user, req, platform ?? req?.body?.platform ?? req?.platform);
}

/**
 * Find-or-create sign-in used by the mobile app.
 * mode 'auto' signs in or creates the account; 'login' and 'register' restrict it.
 */
export async function phoneLoginOrRegister(
  { phoneNumber, password, fullName, name, province, jobRole, email, securityQuestion, securityAnswer, mode = 'auto', platform },
  req = null,
) {
  const normalized = normalizePhoneNumber(phoneNumber);
  const existing = await prisma.user.findUnique({ where: { phoneNumber: normalized } });

  if (existing) {
    if (mode === 'register') {
      throw new AppError(409, 'CONFLICT', 'این شماره موبایل قبلا ثبت شده است');
    }
    const session = await loginWithPhone({ phoneNumber: normalized, password, platform }, req);
    return { ...session, isNewUser: false };
  }

  if (mode === 'login') {
    // Same cost as a wrong password, so the response does not reveal whether
    // an account exists for this number.
    await comparePassword(password, await getDummyHash());
    throw new AppError(401, 'UNAUTHORIZED', 'شماره موبایل یا رمز عبور اشتباه است');
  }

  const created = await createPhoneAccount({
    phoneNumber: normalized,
    password,
    fullName,
    name,
    province,
    jobRole,
    email,
    securityQuestion,
    securityAnswer,
  });
  const session = await startPhoneSession(created, req, platform);
  return { ...session, isNewUser: true };
}

// Backward compatibility.
export const registerUser = register;
