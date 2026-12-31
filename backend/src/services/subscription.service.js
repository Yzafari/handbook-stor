import prisma from '../config/database.js';
import { AppError } from '../utils/response.util.js';
import { logEvent } from './audit.service.js';
import { createNotification } from './notification.service.js';
import { sendExpiryReminderEmail, sendExpiredEmail } from './email.service.js';
import { AUDIT_ACTIONS } from '../config/constants.js';
import {
  getTehranJalaliDayKey,
  getTehranCalendarDayDiff,
  formatTehranJalaliDateTime,
} from '../utils/jalali.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_DURATION_DAYS = 30;
export const EXPIRY_WARNING_DAYS = [7, 3, 1, 0];

function toDate(value) {
  return value ? new Date(value) : null;
}

function expiryOf(sub) {
  return toDate(sub?.expiresAt) ?? toDate(sub?.endDate);
}

function daysRemaining(endDate, now = new Date()) {
  if (!endDate) return 0;
  return Math.max(0, Math.ceil((endDate.getTime() - now.getTime()) / DAY_MS));
}

const persianDigits = (value) => String(value).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);

// A subscription only gives access while it is ACTIVE and not past its expiry.
// `expiresAt` is the source of truth; `endDate` remains the fallback for old rows.
function activeSubscriptionWhere(userId, now = new Date()) {
  return {
    userId,
    status: 'ACTIVE',
    OR: [
      { expiresAt: { gt: now } },
      { expiresAt: null, endDate: { gt: now } },
    ],
  };
}

export async function getActiveSubscription(userId, now = new Date()) {
  return prisma.subscription.findFirst({
    where: activeSubscriptionWhere(userId, now),
    include: { plan: true },
    orderBy: { endDate: 'desc' },
  });
}

/**
 * Active subscription of the account that owns this phone number.
 * Billing and panel access still key on the user id; the phone number is only
 * the lookup key used after the mobile sign-in.
 */
export async function getActiveSubscriptionByPhoneNumber(phoneNumber) {
  if (!phoneNumber) return null;
  const user = await prisma.user.findUnique({
    where: { phoneNumber },
    select: { id: true },
  });
  if (!user) return null;
  return getActiveSubscription(user.id);
}

export function toPublicSubscription(sub) {
  if (!sub) return null;
  const endDate = toDate(sub.endDate);
  const expiresAt = expiryOf(sub);
  return {
    id: sub.id,
    subscriptionCode: sub.subscriptionCode ?? null,
    status: sub.status,
    source: sub.source ?? 'PURCHASE',
    isGift: (sub.source ?? 'PURCHASE') === 'GIFT',
    startDate: toDate(sub.startDate),
    expiresAt,
    startsAt: sub.startDate,
    endsAt: endDate ?? expiresAt,
    daysRemaining: daysRemaining(expiresAt),
    plan: sub.plan ?? null,
  };
}

/** 8-digit Jalali date (Asia/Tehran) + daily sequence. */
export function formatSubscriptionCode(dayKey, sequence) {
  return `${dayKey}${sequence}`;
}

/**
 * Atomically reserves the next daily sequence number and returns the code.
 * The counter upsert locks the day row, so concurrent calls cannot get the same
 * code. Every issued code is written to SubscriptionCodeHistory; if a
 * candidate is already in the history, the next sequence number is taken.
 */
export async function generateSubscriptionCode(client = prisma, now = new Date()) {
  const dayKey = getTehranJalaliDayKey(now);
  const MAX_ATTEMPTS = 10000;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const rows = await client.$queryRaw`
      INSERT INTO "SubscriptionCodeCounter" ("dayKey", "lastNumber", "updatedAt")
      VALUES (${dayKey}, 1, NOW())
      ON CONFLICT ("dayKey") DO UPDATE
        SET "lastNumber" = "SubscriptionCodeCounter"."lastNumber" + 1,
            "updatedAt" = NOW()
      RETURNING "lastNumber"
    `;
    const sequence = Number(rows?.[0]?.lastNumber);
    if (!Number.isInteger(sequence) || sequence < 1) {
      throw new AppError(500, 'SUBSCRIPTION_CODE_FAILED', 'تولید شناسه اشتراک ناموفق بود');
    }
    const code = formatSubscriptionCode(dayKey, sequence);
    const reserved = await client.$queryRaw`
      INSERT INTO "SubscriptionCodeHistory" ("code", "issuedAt")
      VALUES (${code}, NOW())
      ON CONFLICT ("code") DO NOTHING
      RETURNING "code"
    `;
    if (reserved?.length) return code;
  }
  throw new AppError(500, 'SUBSCRIPTION_CODE_FAILED', 'تولید شناسه اشتراک ناموفق بود');
}

/**
 * Creates a subscription or extends the current active one.
 * Extending always starts from the current expiry when it is still in the
 * future (purchased or gift), otherwise from `now`.
 * `source` is 'PURCHASE' for paid flows and 'GIFT' for admin/promotional gifts.
 */
export async function activateSubscription(tx, { userId, planId, durationDays, source = 'PURCHASE', now = new Date() }) {
  const client = tx ?? prisma;

  const plan = await client.plan.findUnique({ where: { id: planId } });
  if (!plan) throw new AppError(404, 'NOT_FOUND', 'پلن یافت نشد');

  const days = Number(durationDays) > 0 ? Number(durationDays) : DEFAULT_DURATION_DAYS;
  const normalizedSource = source === 'GIFT' ? 'GIFT' : 'PURCHASE';

  const currentSub = await client.subscription.findFirst({
    where: activeSubscriptionWhere(userId, now),
    orderBy: { endDate: 'desc' },
  });

  if (currentSub) {
    const base = expiryOf(currentSub) && expiryOf(currentSub) > now ? expiryOf(currentSub) : now;
    const nextExpiry = new Date(base.getTime() + days * DAY_MS);
    const updated = await client.subscription.update({
      where: { id: currentSub.id },
      data: {
        planId,
        endDate: nextExpiry,
        expiresAt: nextExpiry,
        ...(normalizedSource === 'GIFT' ? { source: 'GIFT' } : {}),
      },
    });
    try {
      const { publishToUser } = await import('./realtime.service.js');
      publishToUser(userId, 'subscription.updated', { subscriptionId: updated.id, planId, endDate: nextExpiry });
    } catch { /* optional */ }
    return updated;
  }

  const expiresAt = new Date(now.getTime() + days * DAY_MS);
  const subscriptionCode = await generateSubscriptionCode(client, now);

  const created = await client.subscription.create({
    data: {
      subscriptionCode,
      userId,
      planId,
      status: 'ACTIVE',
      source: normalizedSource,
      startDate: now,
      endDate: expiresAt,
      expiresAt,
    },
  });
  await client.subscriptionCodeHistory.updateMany({
    where: { code: subscriptionCode },
    data: { subscriptionId: created.id },
  });
  try {
    const { publishToUser } = await import('./realtime.service.js');
    publishToUser(userId, 'subscription.updated', { subscriptionId: created.id, planId, endDate: expiresAt });
  } catch { /* optional */ }
  return created;
}

/** Marks overdue ACTIVE subscriptions as EXPIRED and records an in-app notice. */
export async function expireDueSubscriptions(now = new Date()) {
  const dueSubs = await prisma.subscription.findMany({
    where: {
      status: 'ACTIVE',
      OR: [
        { expiresAt: { lt: now } },
        { expiresAt: null, endDate: { lt: now } },
      ],
    },
    include: { user: true, plan: true },
  });

  let processed = 0;

  for (const sub of dueSubs) {
    const expiresAt = expiryOf(sub);
    const updated = await prisma.subscription.updateMany({
      where: { id: sub.id, status: 'ACTIVE' },
      data: { status: 'EXPIRED' },
    });
    if (updated.count === 0) continue;

    await createNotification({
      userId: sub.userId,
      type: 'SUBSCRIPTION_EXPIRED',
      title: 'اشتراک منقضی شد',
      body: `اشتراک ${sub.plan?.name ?? ''} شما در تاریخ ${formatTehranJalaliDateTime(expiresAt)} به پایان رسید. برای ادامه استفاده، لطفا پلن جدیدی خریداری کنید.`,
      subscriptionId: sub.id,
      dedupeKey: `subscription-expired:${sub.id}:${expiresAt ? expiresAt.toISOString() : 'unknown'}`,
    });

    await logEvent({
      userId: sub.userId,
      action: AUDIT_ACTIONS.SUBSCRIPTION_EXPIRED,
      entity: 'Subscription',
      entityId: sub.id,
    });

    if (sub.user?.email) {
      await sendExpiredEmail(sub.user);
    }

    processed += 1;
  }

  return processed;
}

/**
 * Chooses the reminder window (7, 3, 1, or 0 days) from the independent
 * `expiresAt` field using Asia/Tehran calendar days. Returns null outside the
 * warning range or after expiry.
 */
export function getExpiryReminderWindow(expiresAt, now = new Date()) {
  const expiry = toDate(expiresAt);
  if (!expiry) return null;
  const diff = getTehranCalendarDayDiff(expiry, now);
  if (!Number.isFinite(diff) || diff < 0 || diff > 7) return null;
  if (diff === 0) return 0;
  if (diff === 1) return 1;
  if (diff <= 3) return 3;
  return 7;
}

/** Stable key per subscription, expiry timestamp and warning window. */
export function buildExpiryReminderDedupeKey(subscriptionId, expiresAt, windowDays) {
  const expiry = toDate(expiresAt);
  return `subscription-expiry:${subscriptionId}:${expiry ? expiry.toISOString() : 'unknown'}:${windowDays}`;
}

export function buildExpiryReminderMessage({ windowDays, planName, expiresAt }) {
  const when = formatTehranJalaliDateTime(expiresAt);
  const plan = planName ? `اشتراک ${planName} شما` : 'اشتراک شما';
  if (windowDays === 0) {
    return {
      title: 'روز پایان اشتراک',
      body: `${plan} امروز (${when}) به پایان می‌رسد.`,
    };
  }
  return {
    title: 'هشدار نزدیک شدن به پایان اشتراک',
    body: `${plan} ${persianDigits(windowDays)} روز دیگر (${when}) به پایان می‌رسد.`,
  };
}

/**
 * Sends in-app reminders for 7, 3, 1 days before expiry and on expiry day.
 * Base field is `expiresAt` only (never the code prefix). Each window is
 * deduplicated by subscription + expiry timestamp + window, so renewals with a
 * new expiry create fresh reminders while old ones never repeat.
 * No SMS is sent.
 */
export async function sendExpiryReminders({ now = new Date() } = {}) {
  const from = new Date(now.getTime() - DAY_MS);
  const to = new Date(now.getTime() + 8 * DAY_MS);

  const subs = await prisma.subscription.findMany({
    where: {
      status: 'ACTIVE',
      expiresAt: { gte: from, lte: to },
    },
    include: { user: true, plan: true },
  });

  let processed = 0;

  for (const sub of subs) {
    const windowDays = getExpiryReminderWindow(sub.expiresAt, now);
    if (windowDays === null) continue;

    const dedupeKey = buildExpiryReminderDedupeKey(sub.id, sub.expiresAt, windowDays);
    const message = buildExpiryReminderMessage({
      windowDays,
      planName: sub.plan?.name,
      expiresAt: sub.expiresAt,
    });

    const created = await createNotification({
      userId: sub.userId,
      type: 'SUBSCRIPTION_EXPIRING',
      title: message.title,
      body: message.body,
      subscriptionId: sub.id,
      dedupeKey,
    });
    if (!created) continue; // duplicate for this subscription + window

    if (sub.user?.email) {
      await sendExpiryReminderEmail(sub.user);
    }

    processed += 1;
  }

  return processed;
}
