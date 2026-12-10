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
  redis = createClient({ url, disableOfflineQueue: true });

  redis.on('error', error => process.stderr.write(`[redis] ${error?.message || error}\n`));

  // Connect lazily - don't block import
  redis.connect().catch(error => {
    process.stderr.write(`[redis] connection unavailable: ${error?.message || error}\n`);
  });
}

export { redis };
export default redis;
