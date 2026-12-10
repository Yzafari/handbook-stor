import * as Sentry from '@sentry/node';
import { env } from './env.js';
import logger from '../utils/logger.util.js';

// Error reporting is opt-in: without SENTRY_DSN the SDK stays uninitialised and
// every capture call is a no-op, so local development needs no configuration.
const enabled = Boolean(env.SENTRY_DSN) && env.NODE_ENV !== 'test';

if (enabled) {
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.NODE_ENV,
    tracesSampleRate: env.SENTRY_TRACES_SAMPLE_RATE,
    sendDefaultPii: false,
    // Only server failures are reported; 4xx responses are expected API outcomes.
    integrations: [
      Sentry.expressIntegration({
        shouldHandleError(error) {
          const status = error?.status ?? error?.statusCode ?? 500;
          return status >= 500;
        },
      }),
    ],
  });
  logger.info('Sentry error reporting enabled');
}

export { Sentry, enabled };