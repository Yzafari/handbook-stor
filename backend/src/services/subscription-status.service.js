import prisma from '../config/database.js';
import { AppError } from '../utils/response.util.js';
import { getActiveSubscription } from './subscription.service.js';

export const TRIAL_DAYS = 7;
export const EXPIRING_THRESHOLD_DAYS = 10;
export const DAY_MS = 24 * 60 * 60 * 1000;
const ADMIN_ROLES = new Set(['ADMIN', 'SUPER_ADMIN']);

function toDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Trial fields to store when a new account is created (UTC, server clock). */
export function newTrialFields(now = new Date()) {
  const start = toDate(now) ?? new Date();
  return {
    trialStartedAt: start,
    trialEndsAt: new Date(start.getTime() + TRIAL_DAYS * DAY_MS),
  };
}

/** Trial window from the stored user fields. No window when nothing is stored. */
export function resolveTrialWindow(user) {
  if (!user) return null;
  const startedAt = toDate(user.trialStartedAt);
  const endsAt = toDate(user.trialEndsAt)
    ?? (startedAt ? new Date(startedAt.getTime() + TRIAL_DAYS * DAY_MS) : null);
  if (!endsAt) return null;
  return { startedAt, endsAt };
}

export function isTrialActive(user, now = new Date()) {
  const window = resolveTrialWindow(user);
  const current = toDate(now);
  if (!window || !current) return false;
  return window.endsAt.getTime() > current.getTime();
}

function daysUntil(expiry, now) {
  return Math.max(0, Math.ceil((expiry.getTime() - now.getTime()) / DAY_MS));
}

/**
 * Pure policy. Priority order:
 * 1. ADMIN / SUPER_ADMIN: always active.
 * 2. Active paid subscription: active, or expiring when daysRemaining <= 10.
 * 3. Valid trial window: trial.
 * 4. Trial or paid period already ended: expired.
 * 5. No subscription and no trial window: none.
 */
export function computeSubscriptionStatus({ user, activeSubscription = null, now = new Date() } = {}) {
  const current = toDate(now) ?? new Date();
  const serverTime = current.toISOString();
  const role = String(user?.role ?? '').toUpperCase();
  const trial = resolveTrialWindow(user);
  // Trial fields are stored on the account, so a reinstall with the same phone
  // never resets them. hasUsedTrial stays true after the window ends.
  const trialInfo = {
    hasUsedTrial: Boolean(trial),
    trialStartDate: trial?.startedAt ? trial.startedAt.toISOString() : null,
    trialEndDate: trial?.endsAt ? trial.endsAt.toISOString() : null,
  };

  if (ADMIN_ROLES.has(role)) {
    return {
      status: 'active',
      planType: 'paid',
      expiresAt: null,
      daysRemaining: 0,
      serverTime,
      isAdmin: true,
      isActive: true,
      planStartDate: null,
      planEndDate: null,
      ...trialInfo,
    };
  }

  const subExpiry = activeSubscription
    ? (toDate(activeSubscription.expiresAt) ?? toDate(activeSubscription.endDate))
    : null;
  // A row still marked ACTIVE whose expiry has already passed is expired now,
  // even before the cron job marks it EXPIRED. This wins over any trial window.
  if (
    activeSubscription
    && activeSubscription.status === 'ACTIVE'
    && subExpiry
    && subExpiry.getTime() <= current.getTime()
  ) {
    const subStart = toDate(activeSubscription.startDate);
    return {
      status: 'expired',
      planType: 'expired',
      expiresAt: subExpiry.toISOString(),
      daysRemaining: 0,
      serverTime,
      isActive: false,
      planStartDate: subStart ? subStart.toISOString() : null,
      planEndDate: subExpiry.toISOString(),
      ...trialInfo,
    };
  }
  if (
    activeSubscription
    && activeSubscription.status === 'ACTIVE'
    && subExpiry
    && subExpiry.getTime() > current.getTime()
  ) {
    const daysRemaining = daysUntil(subExpiry, current);
    const subStart = toDate(activeSubscription.startDate);
    return {
      status: daysRemaining <= EXPIRING_THRESHOLD_DAYS ? 'expiring' : 'active',
      planType: 'paid',
      expiresAt: subExpiry.toISOString(),
      daysRemaining,
      serverTime,
      isActive: true,
      planStartDate: subStart ? subStart.toISOString() : null,
      planEndDate: subExpiry.toISOString(),
      ...trialInfo,
    };
  }

  if (trial && trial.endsAt.getTime() > current.getTime()) {
    return {
      status: 'trial',
      planType: 'trial',
      expiresAt: trial.endsAt.toISOString(),
      daysRemaining: daysUntil(trial.endsAt, current),
      serverTime,
      isActive: true,
      planStartDate: null,
      planEndDate: null,
      ...trialInfo,
    };
  }

  if (trial) {
    return {
      status: 'expired',
      planType: 'expired',
      expiresAt: trial.endsAt.toISOString(),
      daysRemaining: 0,
      serverTime,
      isActive: false,
      planStartDate: null,
      planEndDate: null,
      ...trialInfo,
    };
  }

  return {
    status: 'none',
    planType: 'none',
    expiresAt: null,
    daysRemaining: 0,
    serverTime,
    isActive: false,
    planStartDate: null,
    planEndDate: null,
    ...trialInfo,
  };
}

export function isSubscriptionExpired(status) {
  return status === 'expired' || status === 'none';
}

/** Server-side status lookup. Always reads fresh data; no status cache exists. */
export async function getSubscriptionStatusForUser(userId, now = new Date()) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, trialStartedAt: true, trialEndsAt: true },
  });
  if (!user) throw new AppError(404, 'NOT_FOUND', 'کاربر یافت نشد');

  let activeSubscription = null;
  if (!ADMIN_ROLES.has(String(user.role).toUpperCase())) {
    activeSubscription = await getActiveSubscription(userId, now);
    if (!activeSubscription) {
      // Also load an ACTIVE row whose expiry already passed, so the status
      // becomes expired immediately instead of falling through to trial/none.
      activeSubscription = await prisma.subscription.findFirst({
        where: {
          userId,
          status: 'ACTIVE',
          OR: [
            { expiresAt: { lte: now } },
            { expiresAt: null, endDate: { lte: now } },
          ],
        },
        orderBy: { endDate: 'desc' },
      });
    }
  }

  return computeSubscriptionStatus({ user, activeSubscription, now });
}
