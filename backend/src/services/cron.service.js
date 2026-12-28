import cron from 'node-cron';
import { randomUUID } from 'crypto';
import redis from '../config/redis.js';
import prisma from '../config/database.js';
import { expireDueSubscriptions, sendExpiryReminders } from './subscription.service.js';
import { expirePendingPayments, reconcilePayments } from './payment.service.js';
import { env } from '../config/env.js';
import logger from '../utils/logger.util.js';
import { ingestStoreFilesDirectory } from '../modules/market/market.excel.ingest.js';
import { buildProtectedSellerExcel } from '../modules/market/market.excel.protected.js';
import { retryPendingPurchaseGifts } from '../modules/market/market.payment.service.js';
import { cleanupSafetyUploads } from './safetyUploadCleanup.service.js';

let isSubscriptionJobRunning = false;
let isPaymentJobRunning = false;
let isReconcileJobRunning = false;
let isMarketIngestRunning = false;
let isMarketExcelRunning = false;
let isGiftJobRunning = false;
let isSafetyCleanupRunning = false;

const RELEASE_LOCK_SCRIPT = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
end
return 0
`;

/**
 * Runs `job` only if this replica acquires the named lock.
 * Uses a Redis lock when Redis is available, and a Postgres advisory lock otherwise.
 * The Redis lock expires after `ttlMs`, so the TTL must exceed the job's worst-case runtime.
 * Returns false when another replica holds the lock.
 */
async function runWithCronLock(jobName, ttlMs, job) {
  const key = `cron:lock:${jobName}`;
  const token = randomUUID();

  let acquired;
  try {
    acquired = await redis.set(key, token, { NX: true, PX: ttlMs });
  } catch (error) {
    logger.warn(`Redis unavailable for cron lock ${jobName}; using database lease`, { error: error.message });
    return runWithDbLeaseLock(jobName, ttlMs, job);
  }

  if (acquired !== 'OK') return false;

  try {
    await job();
  } finally {
    await redis
      .eval(RELEASE_LOCK_SCRIPT, { keys: [key], arguments: [token] })
      .catch(error => logger.warn(`Failed to release cron lock ${jobName}`, { error: error.message }));
  }

  return true;
}

/**
 * Fallback lock when Redis is unavailable. A row in `CronLease` is claimed with a
 * conditional update and released afterwards; the job runs outside any database
 * transaction, so it cannot hold a pooled connection or a stale snapshot for
 * minutes the way the previous advisory-lock transaction did. The lease has a
 * TTL so a crashed replica cannot block the job forever.
 */
export async function runWithDbLeaseLock(jobName, ttlMs, job) {
  const owner = randomUUID();
  const now = new Date();

  await prisma.cronLease.upsert({
    where: { name: jobName },
    create: { name: jobName, owner: null, lockedUntil: null },
    update: {},
  });

  const claimed = await prisma.cronLease.updateMany({
    where: {
      name: jobName,
      OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }],
    },
    data: { owner, lockedUntil: new Date(now.getTime() + ttlMs) },
  });
  if (claimed.count !== 1) return false;

  try {
    await job();
    return true;
  } finally {
    await prisma.cronLease
      .updateMany({
        where: { name: jobName, owner },
        data: { owner: null, lockedUntil: null },
      })
      .catch(error => logger.warn(`Failed to release cron lease ${jobName}`, { error: error.message }));
  }
}

export async function revokeIdleSessions() {
  const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  await prisma.refreshToken.updateMany({
    where: { lastActivityAt: { lt: cutoff }, revokedAt: null, status: 'ACTIVE' },
    data: { revokedAt: new Date(), status: 'Expired' },
  });
}

export async function expireActivationCodes() {
  await prisma.activationCode.updateMany({
    where: { status: 'ACTIVE', expiresAt: { lt: new Date() } },
    data: { status: 'EXPIRED' },
  });
}

export async function expirePendingLogins() {
  await prisma.pendingLogin.updateMany({
    where: { status: 'PENDING', expiresAt: { lt: new Date() } },
    data: { status: 'EXPIRED', resolvedAt: new Date() },
  });
}

export async function expireDeviceChallenges() {
  // Mark expired, single-use challenges as consumed so they cannot be replayed.
  await prisma.deviceChallenge.updateMany({
    where: { verifiedAt: null, expiresAt: { lt: new Date() } },
    data: { expiresAt: new Date(0) },
  });
}

export async function cleanupPushCooldowns() {
  const model = prisma.pushCooldown;
  if (!model) return;
  await model.deleteMany({ where: { expiresAt: { lt: new Date() } } });
}

export function startCronJobs() {
  // در محیط تست، کرون‌جاب‌ها اجرا نشوند
  if (env.NODE_ENV === 'test') {
    return;
  }

  logger.info('Cron jobs initialized.');

  // ۱. هر ساعت: بررسی اشتراک‌های منقضی شده و ارسال یادآوری
  cron.schedule('0 * * * *', async () => {
    if (isSubscriptionJobRunning) return;
    isSubscriptionJobRunning = true;
    try {
      logger.info('Running hourly subscription checks...');
      await runWithCronLock('subscriptions', 10 * 60 * 1000, async () => {
        await expireDueSubscriptions();
        await sendExpiryReminders();
      });
    } catch (error) {
      logger.error('Error in hourly subscription cron:', error);
    } finally {
      isSubscriptionJobRunning = false;
    }
  });

  // ۲. هر ۵ دقیقه: منقضی کردن پرداخت‌های معلق
  cron.schedule('*/5 * * * *', async () => {
    if (isPaymentJobRunning) return;
    isPaymentJobRunning = true;
    try {
      logger.info('Running 5-minute payment expiry checks...');
      await runWithCronLock('pending-payments', 4 * 60 * 1000, () => expirePendingPayments());
    } catch (error) {
      logger.error('Error in payment expiry cron:', error);
    } finally {
      isPaymentJobRunning = false;
    }
  });

  // هر ۱۰ دقیقه: پرداخت‌های PENDING/FAILED اخیر را با درگاه تطبیق بده
  cron.schedule('*/10 * * * *', async () => {
    if (isReconcileJobRunning) return;
    isReconcileJobRunning = true;
    try {
      await runWithCronLock('reconcile-payments', 9 * 60 * 1000, () => reconcilePayments());
    } catch (error) {
      logger.error('Error in payment reconciliation cron:', error);
    } finally {
      isReconcileJobRunning = false;
    }
  });

  // market seller excel every 10 minutes
  cron.schedule('*/10 * * * *', async () => {
    if (isMarketExcelRunning) return;
    isMarketExcelRunning = true;
    try {
      await runWithCronLock('market-seller-excel', 9 * 60 * 1000, async () => {
        const buffer = await buildProtectedSellerExcel();
        const fs = await import('fs/promises');
        const path = await import('path');
        const dir = path.resolve(process.cwd(), 'uploads');
        await fs.mkdir(dir, { recursive: true });
        // Atomic swap: write a temp file first so a failed write never damages the last good file.
        const target = path.join(dir, 'market-sellers.xlsx');
        const tmp = `${target}.tmp`;
        await fs.writeFile(tmp, buffer);
        await fs.rename(tmp, target);
        logger.info('Market seller excel refreshed');
      });
    } catch (error) {
      logger.error('Market seller excel refresh failed', { error: error.message });
    } finally {
      isMarketExcelRunning = false;
    }
  });

  // market store files every 5 minutes
  cron.schedule('*/5 * * * *', async () => {
    if (isMarketIngestRunning) return;
    isMarketIngestRunning = true;
    try {
      await runWithCronLock('market-store-ingest', 4 * 60 * 1000, () => ingestStoreFilesDirectory());
    } catch (error) {
      logger.error('Market store files ingest failed', { error: error.message });
    } finally {
      isMarketIngestRunning = false;
    }
  });

  // Delete safety videos older than 7 days once a day (03:30).
  cron.schedule('30 3 * * *', async () => {
    if (isSafetyCleanupRunning) return;
    isSafetyCleanupRunning = true;
    try {
      await runWithCronLock('safety-uploads', 30 * 60 * 1000, async () => {
        const result = await cleanupSafetyUploads();
        logger.info(`Safety upload cleanup: deleted ${result.deleted} of ${result.scanned} files`);
      });
    } catch (error) {
      logger.error('Safety upload cleanup failed', { error: error.message });
    } finally {
      isSafetyCleanupRunning = false;
    }
  });

  // Retry purchase gifts that failed after payment (every 15 minutes).
  cron.schedule('*/15 * * * *', async () => {
    if (isGiftJobRunning) return;
    isGiftJobRunning = true;
    try {
      await runWithCronLock('purchase-gifts', 10 * 60 * 1000, () => retryPendingPurchaseGifts());
    } catch (error) {
      logger.error('Purchase gift retry failed', { error: error.message });
    } finally {
      isGiftJobRunning = false;
    }
  });

  // Auth cleanup: idle sessions, expired activation codes, expired pending logins (every 15 min).
  let isAuthCleanupRunning = false;
  cron.schedule('*/15 * * * *', async () => {
    if (isAuthCleanupRunning) return;
    isAuthCleanupRunning = true;
    try {
      await runWithCronLock('auth-cleanup', 10 * 60 * 1000, async () => {
        await revokeIdleSessions();
        await expireActivationCodes();
        await expirePendingLogins();
        await expireDeviceChallenges();
        await cleanupPushCooldowns();
      });
    } catch (error) {
      logger.error('Auth cleanup failed', { error: error.message });
    } finally {
      isAuthCleanupRunning = false;
    }
  });
}
