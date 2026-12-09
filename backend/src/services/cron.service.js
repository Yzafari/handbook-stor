import cron from 'node-cron';
import { randomUUID } from 'crypto';
import redis from '../config/redis.js';
import prisma from '../config/prisma.js';
import { expireDueSubscriptions, sendExpiryReminders } from './subscription.service.js';
import { expirePendingPayments, reconcilePayments } from './payment.service.js';
import { env } from '../config/env.js';
import logger from '../utils/logger.util.js';
import { ingestStoreFilesDirectory } from '../modules/market/market.excel.ingest.js';

let isSubscriptionJobRunning = false;
let isPaymentJobRunning = false;
let isReconcileJobRunning = false;
let isMarketIngestRunning = false;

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
    logger.warn(`Redis unavailable for cron lock ${jobName}; using Postgres advisory lock`, { error: error.message });
    return runWithPgAdvisoryLock(jobName, ttlMs, job);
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
 * Fallback lock when Redis is unavailable. The advisory lock is taken inside an
 * interactive transaction so it stays on one connection for the whole job. Postgres
 * releases it on commit, rollback, or disconnect, so a crashed replica cannot hold it forever.
 * `ttlMs` is used as the transaction timeout.
 */
async function runWithPgAdvisoryLock(jobName, ttlMs, job) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        const [{ locked }] = await tx.$queryRaw`
          SELECT pg_try_advisory_xact_lock(hashtext(${`cron:lock:${jobName}`})) AS locked
        `;
        if (!locked) return false;

        await job();
        return true;
      },
      { timeout: ttlMs, maxWait: 5000 }
    );
  } catch (error) {
    logger.error(`Postgres advisory lock path failed for ${jobName}`, { error: error.message });
    throw error;
  }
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
}
