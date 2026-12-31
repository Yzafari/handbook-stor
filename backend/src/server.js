import { Sentry } from './config/sentry.js';
import app from './app.js';
import prisma from './config/database.js';
import { startCronJobs } from './services/cron.service.js';
import logger from './utils/logger.util.js';
import { env } from './config/env.js';
import { closeRedisCache } from './services/cache/redis-cache.js';
import { closeRedis } from './config/redis.js';
import { attachRealtime, closeRealtimePubSub } from './services/realtime.service.js';
import { ensureDefaultPlans } from './services/plan.service.js';
import { ensureDefaultServiceCategories, ensureDefaultServices } from './services/services.service.js';

const port = env.PORT;
const SHUTDOWN_TIMEOUT_MS = 10_000;

const server = app.listen(port, () => {
  try { attachRealtime(server); } catch (e) { logger.error('realtime attach failed', { message: e?.message }); }
  logger.info(`Server listening on port ${port}`);
  // Make sure the one-month, six-month and one-year plans exist so their
  // purchase flow works even when the seed script was never run.
  ensureDefaultPlans().catch((error) => {
    logger.error('Failed to ensure default plans:', { message: error?.message });
  });
  ensureDefaultServiceCategories()
    .then(() => ensureDefaultServices())
    .catch((error) => {
      logger.error('Failed to ensure default services:', { message: error?.message });
    });
  // A scheduler that fails to start must not take the API down with it: the
  // request path is already serving at this point.
  try {
    startCronJobs();
  } catch (error) {
    logger.error('Failed to start cron jobs:', { message: error?.message, stack: error?.stack });
    Sentry.captureException(error);
  }
});

// Bind failures (e.g. EADDRINUSE) are emitted on the server, not thrown, so
// without this handler the process would crash with an unhandled 'error' event.
server.on('error', (error) => {
  logger.error('HTTP server error:', { message: error?.message, code: error?.code });
  shutdown('serverError');
});

let isShuttingDown = false;

async function shutdown(signal) {
  // Multiple signals (or a signal plus an uncaught exception) can arrive in
  // quick succession; only the first one should drive the shutdown.
  if (isShuttingDown) return;
  isShuttingDown = true;

  logger.info(`Received ${signal}. Starting graceful shutdown...`);

  // If a connection refuses to close, force the process down rather than
  // hanging forever. The timer is intentionally not unref'd: it must keep the
  // event loop alive long enough to fire if close() never completes.
  const forceExitTimer = setTimeout(() => {
    logger.error(`Graceful shutdown timed out after ${SHUTDOWN_TIMEOUT_MS}ms. Forcing exit.`);
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);

  try {
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
      // Node 18.2+: proactively close idle keep-alive connections so close()
      // can complete instead of waiting for them to time out.
      server.closeIdleConnections?.();
    });
    logger.info('HTTP server closed.');

    await prisma.$disconnect();
    await closeRealtimePubSub();
    await closeRedisCache();
    await closeRedis();
    logger.info('Database and cache connections closed.');

    clearTimeout(forceExitTimer);
    process.exit(0);
  } catch (error) {
    logger.error('Error during graceful shutdown:', {
      message: error?.message,
      stack: error?.stack,
    });
    clearTimeout(forceExitTimer);
    process.exit(1);
  }
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection:', {
    message: reason?.message ?? String(reason),
    stack: reason?.stack,
  });
  // No-op when Sentry is not configured (no SENTRY_DSN).
  Sentry.captureException(reason);
});

process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception:', {
    message: error?.message,
    stack: error?.stack,
  });
  Sentry.captureException(error);
  setTimeout(() => process.exit(1), 1000).unref();
});
