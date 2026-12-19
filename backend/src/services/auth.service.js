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

// Reuse of a token rotated within this window is treated as a benign race
// (e.g. two tabs refreshing at once) and does not revoke every session.
const REUSE_WINDOW_MS = 10_000;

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

    const {
    token: refreshToken,
    tokenHash,
    expiresAt,
  } = generateRefreshToken();

  // A new sign-in moves tokenVersion forward, so any pending password-reset
  // link issued before this login stops working.
  const nextTokenVersion = Number(user.tokenVersion ?? 0) + 1;

  const nowTs = new Date();
  try {
    await prisma.$transaction(async (tx) => {
      const existingSession = await tx.refreshToken?.findFirst?.({
        where: { userId: user.id, platform: loginPlatform, revokedAt: null, expiresAt: { gt: nowTs } },
      });
      if (existingSession) {
        throw new AppError(409, 'SESSION_CONFLICT', sessionConflictMessage(loginPlatform));
      }
      await tx.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: 0,
          lockedUntil: null,
          lastLoginAt: new Date(),
          tokenVersion: { increment: 1 },
        },
      });
      await tx.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash,
          platform: loginPlatform,
          expiresAt,
          ip: req?.ip ?? null,
          userAgent: req?.headers?.['user-agent'] ?? null,
        },
      });
    });
  } catch (error) {
    if (error?.code === 'P2002') {
      throw new AppError(409, 'SESSION_CONFLICT', sessionConflictMessage(loginPlatform));
    }
    throw error;
  }

  user.tokenVersion = nextTokenVersion;
  // Clear the 10-second auth cache, so the middleware rejects old access tokens now.
  await deleteCachedJson(`auth:user:${user.id}`);
  const accessToken = signAccessToken({
    sub: user.id,
    role: user.role,
    jobRole: user.jobRole ?? null,
    tokenVersion: nextTokenVersion,
  });

  await logEvent({
    userId: user.id,
    action: AUDIT_ACTIONS.LOGIN_SUCCESS,
  });

  // CRITICAL FIX:
  // toPublicUser now returns a plain object, not a Promise.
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

  if (
    !storedToken ||
    storedToken.user?.isActive === false ||
    storedToken.revokedAt ||
    storedToken.expiresAt < new Date()
  ) {
    if (storedToken && storedToken.revokedAt) {
      const sinceRevokedMs = Date.now() - new Date(storedToken.revokedAt).getTime();

      // Within the window, return the same 401 without revoking any session.
      if (sinceRevokedMs > REUSE_WINDOW_MS) {
        await prisma.$transaction([
          prisma.refreshToken.updateMany({ where: { userId: storedToken.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
          prisma.user.update({ where: { id: storedToken.userId }, data: { tokenVersion: { increment: 1 } } }),
        ]);
        await deleteCachedJson(`auth:user:${storedToken.userId}`);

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

  const rotated = await prisma.$transaction(async (tx) => {
    const now = new Date();
    const claimed = await tx.refreshToken.updateMany({
      where: { id: storedToken.id, revokedAt: null, expiresAt: { gt: now } },
      data: { revokedAt: now },
    });
    if (claimed.count !== 1) {
      // Another request rotated (or revoked) this token first. This is a benign
      // concurrent refresh, not token theft: leave the winner's tokens intact and
      // let this caller fail with a plain 401.
      return false;
    }
    await tx.refreshToken.create({
      data: {
        userId: storedToken.userId,
        tokenHash: newHash,
        platform: storedToken.platform || 'WEB',
        expiresAt,
        lastActivityAt: new Date(),
        ip: req?.ip ?? null,
        userAgent: req?.headers?.['user-agent'] ?? null,
      },
    });
    return true;
  });
  if (!rotated) throw new AppError(401, 'UNAUTHORIZED', 'توکن قبلاً استفاده یا باطل شده است');

  const accessToken = signAccessToken({
    sub: storedToken.user.id,
    role: storedToken.user.role,
    jobRole: storedToken.user.jobRole ?? null,
    tokenVersion: storedToken.user.tokenVersion ?? 0,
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

/** Logout. */
export async function logout(refreshToken) {
  if (!refreshToken) return;
  const storedToken = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(refreshToken) },
  });
  const userId = storedToken?.userId;
  if (!userId) {
    // Fallback: revoke just this token if no user found.
    await prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(refreshToken) },
      data: { revokedAt: new Date() },
    });
    return;
  }
  const platform = storedToken?.platform || 'WEB';
  // Revoke only the refresh tokens of the same platform, so signing out of
  // the web does not terminate the mobile session (and vice versa).
  await prisma.refreshToken.updateMany({
    where: { userId, platform, revokedAt: null },
    data: { revokedAt: new Date() },
  });

  await deleteCachedJson(`auth:user:${userId}`);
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

export function sessionConflictMessage(platform) {
  return platform === 'MOBILE'
    ? 'برای این حساب کاربری یک نشست فعال در نسخه موبایل وجود دارد. ابتدا از دستگاه قبلی خارج شوید.'
    : 'برای این حساب کاربری یک نشست فعال در نسخه وب وجود دارد. ابتدا از نشست قبلی خارج شوید و سپس مجدداً تلاش کنید.';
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
  const sessionPlatform = normalizePlatform(platform);
  const { token: refreshToken, tokenHash, expiresAt } = generateRefreshToken();

  // A new sign-in moves tokenVersion forward, so any pending password-reset
  // link issued before this login stops working.
  const nextTokenVersion = Number(user.tokenVersion ?? 0) + 1;

    const now = new Date();
  try {
    await prisma.$transaction(async (tx) => {
      const existingSession = await tx.refreshToken?.findFirst?.({
        where: { userId: user.id, platform: sessionPlatform, revokedAt: null, expiresAt: { gt: now } },
      });
      if (existingSession) {
        throw new AppError(409, 'SESSION_CONFLICT', sessionConflictMessage(sessionPlatform));
      }
      await tx.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: 0,
          lockedUntil: null,
          lastLoginAt: new Date(),
          tokenVersion: { increment: 1 },
        },
      });
      await tx.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash,
          platform: sessionPlatform,
          expiresAt,
          ip: req?.ip ?? null,
          userAgent: req?.headers?.['user-agent'] ?? null,
        },
      });
    });
  } catch (error) {
    if (error?.code === 'P2002') {
      throw new AppError(409, 'SESSION_CONFLICT', sessionConflictMessage(sessionPlatform));
    }
    throw error;
  }

  user.tokenVersion = nextTokenVersion;
  // Clear the 10-second auth cache, so the middleware rejects old access tokens now.
  await deleteCachedJson(`auth:user:${user.id}`);
  const accessToken = signAccessToken({
    sub: user.id,
    role: user.role,
    jobRole: user.jobRole ?? null,
    tokenVersion: nextTokenVersion,
  });

  await logEvent({ userId: user.id, action: AUDIT_ACTIONS.LOGIN_SUCCESS });

  return { accessToken, refreshToken, user: toPublicUser(user) };
}

/** Create a phone account. The caller must handle the conflict case. */
async function createPhoneAccount({ phoneNumber, password, fullName, name, province, jobRole, email }) {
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
    throw new AppError(401, 'UNAUTHORIZED', errorMessage);
  }

  return startPhoneSession(user, req, platform ?? req?.body?.platform ?? req?.platform);
}

/**
 * Find-or-create sign-in used by the mobile app.
 * mode 'auto' signs in or creates the account; 'login' and 'register' restrict it.
 */
export async function phoneLoginOrRegister(
  { phoneNumber, password, fullName, name, province, jobRole, email, mode = 'auto', platform },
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
  });
  const session = await startPhoneSession(created, req, platform);
  return { ...session, isNewUser: true };
}

// Backward compatibility.
export const registerUser = register;
