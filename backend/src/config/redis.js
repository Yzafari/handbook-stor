import { createClient } from 'redis';

// No REDIS_URL means Redis is not part of this deployment (a laptop, or a host
// where Redis is optional). Guessing redis://127.0.0.1:6379 used to start an
// endless reconnect loop that only produced log noise, because containers and
// PaaS hosts usually have no Redis on loopback.
//
// The stub fails every call on purpose: callers already handle an unavailable
// Redis (the cron locker falls back to the CronLease table), so the behaviour is
// the same as a broken connection without the retry storm.
const notConfigured = () => Promise.reject(new Error('REDIS_URL is not configured'));

const url = process.env.REDIS_URL;

let redis;

if (!url) {
  process.stderr.write('[redis] REDIS_URL is not set; Redis-backed features are disabled\n');
  redis = {
    isOpen: false,
    isReady: false,
    connect: async () => { throw new Error('REDIS_URL is not configured'); },
    get: notConfigured,
    set: notConfigured,
    del: notConfigured,
    eval: notConfigured,
    incrBy: notConfigured,
    expire: notConfigured,
    quit: async () => {},
  };
} else {
  redis = createClient({
    url,
    disableOfflineQueue: true,
    socket: {
      connectTimeout: 5000,
      // Keep retrying with capped exponential backoff and jitter so a startup
      // race does not create a tight retry loop or a synchronized retry storm.
      reconnectStrategy: (retries) => {
        const base = Math.min(200 * 2 ** Math.min(retries, 5), 5000);
        const jitter = Math.floor(Math.random() * Math.max(1, base * 0.2));
        return base + jitter;
      },
    },
  });

  let lastErrorLogAt = 0;
  const ERROR_LOG_INTERVAL_MS = 60 * 1000;
  redis.on('error', (error) => {
    const now = Date.now();
    if (now - lastErrorLogAt < ERROR_LOG_INTERVAL_MS) return;
    lastErrorLogAt = now;
    const code = error?.code ? ` (${error.code})` : '';
    process.stderr.write(`[redis] ${error?.message || error}${code}\n`);
  });

  // Start connecting after the synchronous module imports finish. Starting it
  // during import made the connect timer fire while the event loop was still
  // blocked loading the rest of the app, which logged a false "Connection
  // timeout" on every boot even though Redis was reachable.
  setImmediate(() => {
    redis.connect().catch((error) => {
      const code = error?.code ? ` (${error.code})` : '';
      process.stderr.write(`[redis] connection unavailable: ${error?.message || error}${code}\n`);
    });
  });
}

export async function closeRedis() {
  if (typeof redis.quit !== 'function') return;
  try {
    if (redis.isOpen) await redis.quit();
  } catch { /* ignore shutdown errors */ }
}

export { redis };
export default redis;
