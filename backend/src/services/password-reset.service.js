import prisma from '../config/database.js';
import { AppError } from '../utils/response.util.js';
import { hashPassword } from '../utils/hash.util.js';
import {
  signPasswordResetToken,
  verifyPasswordResetToken,
  passwordResetFingerprint,
  safeEqualText,
} from '../utils/jwt.util.js';
import { normalizePhoneNumber } from './auth.service.js';
import { logEvent } from './audit.service.js';
import { createNotification } from './notification.service.js';
import { deleteCachedJson } from './cache/redis-cache.js';
import { sendMail } from './email.service.js';
import { AUDIT_ACTIONS } from '../config/constants.js';

// A reset link is valid for 30 minutes. Single use, new login and password
// change all come from tokenVersion: reset, login and password change each
// increment it, so an older link never matches. The password-hash fingerprint
// adds a second check tied to the current password.
const RESET_TTL_MS = 30 * 60 * 1000;

function buildResetTokenClaims(user) {
  return {
    sub: user.id,
    tv: Number(user.tokenVersion ?? 0),
    pf: passwordResetFingerprint(user.password),
  };
}

// The answer never depends on whether the account or the phone number exists.
export const GENERIC_REQUEST_MESSAGE =
  'اگر حسابی با این مشخصات وجود داشته باشد و ایمیل معتبری داشته باشد، لینک بازیابی ارسال می‌شود.';
const INVALID_TOKEN_MESSAGE = 'لینک بازیابی نامعتبر یا منقضی شده است';

function frontendBaseUrl() {
  return String(process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
}

export function buildResetUrl(token) {
  return `${frontendBaseUrl()}/reset-password?token=${encodeURIComponent(token)}`;
}

/**
 * Email delivery is only possible when a real SMTP host is configured. The
 * default value 'localhost' points to a local test mailbox, not a real service,
 * so it does not count as configured.
 */
export function isEmailDeliveryConfigured() {
  const host = String(process.env.SMTP_HOST ?? '').trim().toLowerCase();
  if (!host) return false;
  return !['localhost', '127.0.0.1', '::1', 'example.invalid'].includes(host);
}

function hasDeliverableEmail(email) {
  if (typeof email !== 'string' || !email.includes('@')) return false;
  // Deleted accounts keep a placeholder address that must never receive mail.
  return !email.toLowerCase().endsWith('@deleted.local');
}

async function findUserByIdentifier(identifier) {
  const raw = String(identifier ?? '').trim();
  if (!raw) return null;
  const compact = raw.replace(/[\s-]+/g, '');
  if (/^(?:\+98|0098|0)?9\d{9}$/.test(compact)) {
    try {
      return await prisma.user.findUnique({ where: { phoneNumber: normalizePhoneNumber(compact) } });
    } catch {
      return null;
    }
  }
  return prisma.user.findUnique({ where: { email: raw.toLowerCase() } });
}

/**
 * Start a password recovery by email. The response is always the same generic
 * message, so an attacker cannot test whether a phone number or email exists.
 * A link is only sent when the account has a real email and SMTP is configured.
 */
export async function requestPasswordReset({ identifier } = {}) {
  const user = await findUserByIdentifier(identifier);

  if (
    user &&
    user.isActive !== false &&
    hasDeliverableEmail(user.email) &&
    isEmailDeliveryConfigured()
  ) {
    try {
      const token = signPasswordResetToken(buildResetTokenClaims(user));
      const link = buildResetUrl(token);
      await sendMail(
        user.email,
        'بازیابی رمز عبور هندبوک توزیع',
        [
          `سلام ${user.name ?? 'کاربر'}،`,
          'برای تعیین رمز عبور جدید روی این لینک یک‌بارمصرف بزنید. این لینک تا ۳۰ دقیقه معتبر است:',
          link,
          'اگر این درخواست از سوی شما نبود، این پیام را نادیده بگیرید.',
        ].join('\n'),
      );
      await logEvent({
        userId: user.id,
        action: AUDIT_ACTIONS.PASSWORD_RESET_REQUESTED,
        entity: 'User',
        entityId: user.id,
      });
    } catch {
      // Delivery problems must not change the answer or reveal the account.
    }
  }

  return { message: GENERIC_REQUEST_MESSAGE };
}

/**
 * Set a new password with a valid, unexpired, unused reset token.
 * All previous sessions are revoked: tokenVersion goes up and every refresh
 * token of the user is marked revoked.
 */
export async function resetPassword({ token, newPassword } = {}, req = null) {
  let decoded;
  try {
    decoded = verifyPasswordResetToken(String(token ?? ''));
  } catch {
    throw new AppError(400, 'INVALID_RESET_TOKEN', INVALID_TOKEN_MESSAGE);
  }

  const user = await prisma.user.findUnique({ where: { id: decoded.sub } });
  if (!user || user.isActive === false) {
    throw new AppError(400, 'INVALID_RESET_TOKEN', INVALID_TOKEN_MESSAGE);
  }

  const currentVersion = Number(user.tokenVersion ?? 0);
  const fingerprintOk = safeEqualText(decoded.pf, passwordResetFingerprint(user.password));
  if (currentVersion !== Number(decoded.tv ?? 0) || !fingerprintOk) {
    throw new AppError(400, 'INVALID_RESET_TOKEN', INVALID_TOKEN_MESSAGE);
  }

  const newHash = await hashPassword(newPassword);
  const expectedVersion = currentVersion;
  const expectedPassword = user.password;

  const changed = await prisma.$transaction(async (tx) => {
    // The version and hash checks make the token single-use even under a race.
    const claimed = await tx.user.updateMany({
      where: { id: user.id, tokenVersion: expectedVersion, password: expectedPassword },
      data: {
        password: newHash,
        tokenVersion: { increment: 1 },
        failedLoginCount: 0,
        lockedUntil: null,
      },
    });
    if (claimed.count !== 1) return false;
    await tx.refreshToken.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return true;
  });

  if (!changed) {
    throw new AppError(400, 'INVALID_RESET_TOKEN', INVALID_TOKEN_MESSAGE);
  }

  await deleteCachedJson(`auth:user:${user.id}`);
  await logEvent({
    userId: user.id,
    action: AUDIT_ACTIONS.PASSWORD_RESET_COMPLETED,
    entity: 'User',
    entityId: user.id,
    req,
  });
  await createNotification({
    userId: user.id,
    type: 'SECURITY',
    title: 'بازیابی رمز عبور',
    body: 'رمز عبور شما با لینک بازیابی تغییر کرد و نشست‌های قبلی بسته شدند.',
  });

  return { message: 'رمز عبور با موفقیت تغییر کرد. دوباره وارد شوید.' };
}

/**
 * Admin-assisted recovery for accounts without a usable email: ADMIN and
 * SUPER_ADMIN can issue a one-time reset link and give it to the user out of
 * band. Only SUPER_ADMIN can issue a link for another SUPER_ADMIN account.
 * The token is never stored in the audit log; the action is recorded instead.
 */
export async function issuePasswordResetByAdmin({ actor, userId, req } = {}) {
  const actorRole = String(actor?.role || '').toUpperCase();
  if (!actor || !['ADMIN', 'SUPER_ADMIN'].includes(actorRole)) {
    throw new AppError(403, 'FORBIDDEN', 'این عملیات فقط برای مدیران مجاز است');
  }
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new AppError(404, 'NOT_FOUND', 'کاربر یافت نشد');
  }
  if (String(user.role || '').toUpperCase() === 'SUPER_ADMIN' && actorRole !== 'SUPER_ADMIN') {
    throw new AppError(403, 'FORBIDDEN', 'فقط مدیر ارشد می‌تواند رمز مدیر ارشد را بازیابی کند');
  }
  if (user.isActive === false) {
    throw new AppError(400, 'ACCOUNT_DISABLED', 'حساب کاربر غیرفعال است');
  }

  const token = signPasswordResetToken(buildResetTokenClaims(user));
  const expiresAt = new Date(Date.now() + RESET_TTL_MS).toISOString();

  await logEvent({
    userId: actor.id,
    action: AUDIT_ACTIONS.PASSWORD_RESET_ISSUED,
    entity: 'User',
    entityId: user.id,
    req,
    metadata: { targetUserId: user.id, expiresAt },
  });

  return { resetUrl: buildResetUrl(token), expiresAt };
}
