import cron from 'node-cron';
import { randomUUID } from 'crypto';
import redis from '../config/redis.js';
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
 * Runs `job` only if this replica acquires the named Redis lock.
 * The lock expires after `ttlMs`, so the TTL must exceed the job's worst-case runtime.
 * Returns false when another replica holds the lock or Redis is unavailable.
 */
async function runWithCronLock(jobName, ttlMs, job) {
  const key = `cron:lock:${jobName}`;
  const token = randomUUID();

  let acquired;
  try {
    acquired = await redis.set(key, token, { NX: true, PX: ttlMs });
  } catch (error) {
    logger.warn(`Cron lock unavailable for ${jobName}; skipping run`, { error: error.message });
    return false;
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
