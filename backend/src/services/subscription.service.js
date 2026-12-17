import prisma from '../config/database.js';
import { AppError } from '../utils/response.util.js';
import { logEvent } from './audit.service.js';
import { createNotification } from './notification.service.js';
import { sendExpiryReminderEmail, sendExpiredEmail } from './email.service.js';
import { AUDIT_ACTIONS, PAYMENT } from '../config/constants.js';
import { getTehranJalaliDayKey } from '../utils/jalali.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_DURATION_DAYS = 30;
const REMINDER_DEDUPE_DAYS = 7;

function toDate(value) {
  return value ? new Date(value) : null;
}

function daysRemaining(endDate, now = new Date()) {
  if (!endDate) return 0;
  return Math.max(0, Math.ceil((endDate.getTime() - now.getTime()) / DAY_MS));
}

export async function getActiveSubscription(userId) {
  return prisma.subscription.findFirst({
    where: { userId, status: { in: ['ACTIVE', 'CANCELED'] }, endDate: { gt: new Date() } },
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
  return {
    id: sub.id,
    subscriptionCode: sub.subscriptionCode ?? null,
    status: sub.status,
    startDate: toDate(sub.startDate),
    expiresAt: toDate(sub.expiresAt) ?? endDate,
    startsAt: sub.startDate,
    endsAt: endDate,
    daysRemaining: daysRemaining(endDate),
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

export async function cancelSubscription(userId) {
  const sub = await getActiveSubscription(userId);
  if (!sub) throw new AppError(404, 'NOT_FOUND', 'اشتراک فعالی یافت نشد');

  if (sub.status === 'CANCELED') {
    return toPublicSubscription(sub);
  }

  const updated = await prisma.subscription.update({
    where: { id: sub.id },
    data: { status: 'CANCELED' },
  });

  await logEvent({
    userId,
    action: AUDIT_ACTIONS.SUBSCRIPTION_CANCELED,
    entity: 'Subscription',
    entityId: sub.id,
  });

  return toPublicSubscription({ ...updated, plan: sub.plan });
}

export async function activateSubscription(tx, { userId, planId, durationDays }) {
  const client = tx ?? prisma;

  const plan = await client.plan.findUnique({ where: { id: planId } });
  if (!plan) throw new AppError(404, 'NOT_FOUND', 'پلن یافت نشد');

  const days = Number(durationDays) > 0 ? Number(durationDays) : DEFAULT_DURATION_DAYS;
  const now = new Date();

  const currentSub = await client.subscription.findFirst({
    where: { userId, status: 'ACTIVE', endDate: { gt: now } },
    orderBy: { endDate: 'desc' },
  });

  if (currentSub) {
    const base = currentSub.endDate && currentSub.endDate > now ? currentSub.endDate : now;
    const nextEnd = new Date(base.getTime() + days * DAY_MS);
    return client.subscription.update({
      where: { id: currentSub.id },
      data: { planId, endDate: nextEnd, expiresAt: nextEnd },
    });
  }

  const endDate = new Date(now.getTime() + days * DAY_MS);
  const subscriptionCode = await generateSubscriptionCode(client, now);

  const created = await client.subscription.create({
    data: {
      subscriptionCode,
      userId,
      planId,
      status: 'ACTIVE',
      startDate: now,
      endDate,
      expiresAt: endDate,
    },
  });
  await client.subscriptionCodeHistory.updateMany({
    where: { code: subscriptionCode },
    data: { subscriptionId: created.id },
  });
  return created;
}

export async function expireDueSubscriptions() {
  const now = new Date();

  const dueSubs = await prisma.subscription.findMany({
    where: { status: 'ACTIVE', endDate: { lt: now } },
    include: { user: true },
  });

  let processed = 0;

  for (const sub of dueSubs) {
    await prisma.subscription.update({
      where: { id: sub.id },
      data: { status: 'EXPIRED' },
    });

    await createNotification({
      userId: sub.userId,
      type: 'SUBSCRIPTION_EXPIRED',
      title: 'اشتراک منقضی شد',
      body: 'اشتراک شما به پایان رسید. برای ادامه استفاده، لطفا پلن جدیدی خریداری کنید.',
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

export async function sendExpiryReminders() {
  const now = new Date();
  
  // خواندن از فایل تنظیمات با یک مقدار پشتیبان برای امنیت بیشتر
  const reminderDays = PAYMENT?.REMINDER_DAYS_BEFORE ?? 3; 
  const threshold = new Date(now.getTime() + (reminderDays * DAY_MS));

  const subs = await prisma.subscription.findMany({
    where: {
      status: 'ACTIVE',
      endDate: { gt: now, lte: threshold },
    },
    include: { user: true, plan: true },
  });

  let processed = 0;

  for (const sub of subs) {
    const alreadyReminded = await prisma.notification.findFirst({
      where: {
        userId: sub.userId,
        type: 'SUBSCRIPTION_EXPIRING',
        createdAt: { gte: new Date(now.getTime() - REMINDER_DEDUPE_DAYS * DAY_MS) },
      },
      select: { id: true },
    });
    if (alreadyReminded) continue;

    await createNotification({
      userId: sub.userId,
      type: 'SUBSCRIPTION_EXPIRING',
      title: 'یادآوری انقضا',
      body: `اشتراک ${sub.plan?.name ?? ''} شما تا ${reminderDays} روز دیگر به پایان می‌رسد.`,
    });

    if (sub.user?.email) {
      await sendExpiryReminderEmail(sub.user);
    }

    processed += 1;
  }

  return processed;
}
