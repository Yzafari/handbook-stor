import { AppError } from '../utils/response.util.js';
import logger from '../utils/logger.util.js';

/**
 * Shared Redis counters with a bounded-by-window in-process fallback.
 * The fallback keeps the API available when Redis is down; when Redis is
 * healthy all API replicas share the same counters.
 *
 * With `requireShared: true` there is no local fallback: an unavailable Redis
 * fails the request with 503 so the caller sees the outage instead of silently
 * getting per-replica limits.
 */
export class HybridRateLimitStore {
  constructor(namespace, shared = {}, options = {}) {
    this.namespace = namespace;
    this.prefix = `handbook:ratelimit:${namespace}:`;
    this.shared = shared;
    this.requireShared = Boolean(options.requireShared);
    this.local = new Map();
    this.windowMs = 60_000;
    this.localKeys = false;
    this.cleanupTimer = null;
  }

  sharedUnavailable(error) {
    logger.error('Rate limit store unavailable', {
      namespace: this.namespace,
      message: error?.message ?? 'shared counter returned no result',
    });
    return new AppError(
      503,
      'RATE_LIMIT_STORE_UNAVAILABLE',
      'سرویس محدودیت نرخ در دسترس نیست؛ کمی بعد دوباره تلاش کنید'
    );
  }

  init(options) {
    this.windowMs = Number(options.windowMs) || this.windowMs;
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
    this.cleanupTimer = setInterval(() => this.cleanupExpired(), Math.max(1000, Math.min(this.windowMs, 60_000)));
    this.cleanupTimer.unref?.();
  }

  cleanupExpired(now = Date.now()) {
    for (const [localKey, entry] of this.local) {
      if (entry.resetTime.getTime() <= now) this.local.delete(localKey);
    }
  }

  async increment(key) {
    const redisKey = `${this.prefix}${key}`;
    if (this.shared.increment) {
      let result = null;
      let failure = null;
      try {
        result = await this.shared.increment(redisKey, this.windowMs);
      } catch (error) {
        failure = error;
      }
      if (result) return result;
      if (this.requireShared) throw this.sharedUnavailable(failure);
    } else if (this.requireShared) {
      throw this.sharedUnavailable(new Error('No shared rate-limit counter configured'));
    }
    const now = Date.now();
    let entry = this.local.get(key);
    if (!entry || entry.resetTime.getTime() <= now) {
      entry = { totalHits: 0, resetTime: new Date(now + this.windowMs) };
    }
    entry.totalHits += 1;
    this.local.set(key, entry);
    return { totalHits: entry.totalHits, resetTime: entry.resetTime };
  }

  async decrement(key) {
    const redisKey = `${this.prefix}${key}`;
    if (this.shared.decrement) {
      let ok = false;
      let failure = null;
      try {
        ok = await this.shared.decrement(redisKey);
      } catch (error) {
        failure = error;
      }
      if (ok) return;
      if (this.requireShared) throw this.sharedUnavailable(failure);
    } else if (this.requireShared) {
      throw this.sharedUnavailable(new Error('No shared rate-limit counter configured'));
    }
    const entry = this.local.get(key);
    if (!entry) return;
    entry.totalHits -= 1;
    if (entry.totalHits <= 0) this.local.delete(key);
  }

  async resetKey(key) {
    const redisKey = `${this.prefix}${key}`;
    this.local.delete(key);
    if (!this.shared.reset) {
      if (this.requireShared) throw this.sharedUnavailable(new Error('No shared rate-limit counter configured'));
      return;
    }
    let ok = false;
    let failure = null;
    try {
      ok = await this.shared.reset(redisKey);
    } catch (error) {
      failure = error;
    }
    if (!ok && this.requireShared) throw this.sharedUnavailable(failure);
  }

  async shutdown() {
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
    this.cleanupTimer = null;
    this.local.clear();
  }
}
