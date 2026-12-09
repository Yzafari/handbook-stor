import { createClient } from 'redis';

const url = process.env.REDIS_URL || 'redis://127.0.0.1:6379';
const redis = createClient({ url, disableOfflineQueue: true });

redis.on('error', error => process.stderr.write(`[redis] ${error?.message || error}\n`));

// Connect lazily - don't block import
redis.connect().catch(error => {
  process.stderr.write(`[redis] connection unavailable: ${error?.message || error}\n`);
});

export { redis };
export default redis;
