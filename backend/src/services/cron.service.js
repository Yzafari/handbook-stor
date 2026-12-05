import cron from 'node-cron';
import { expireDueSubscriptions, sendExpiryReminders } from './subscription.service.js';
import { expirePendingPayments, reconcilePayments } from './payment.service.js';
import { env } from '../config/env.js';
import logger from '../utils/logger.util.js';
import { ingestStoreFilesDirectory } from '../modules/market/market.excel.ingest.js';

let isSubscriptionJobRunning = false;
let isPaymentJobRunning = false;
let isReconcileJobRunning = false;
let isMarketIngestRunning = false;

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
      await expireDueSubscriptions();
      await sendExpiryReminders();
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
      await expirePendingPayments();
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
      await reconcilePayments();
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
      await ingestStoreFilesDirectory();
    } catch (error) {
      logger.error('Market store files ingest failed', { error: error.message });
    } finally {
      isMarketIngestRunning = false;
    }
  });
}
