// Pure polling/deduplication policy for the web pending-login transport.
// Kept free of React Native imports so node --test can cover it directly.

export const PENDING_POLL_INTERVAL_MS = 4000;
export const PENDING_POLL_MAX_BACKOFF_MS = 30000;
export const STATUS_POLL_INTERVAL_MS = 2500;
export const STATUS_POLL_MAX_BACKOFF_MS = 10000;
export const PENDING_DEDUP_TTL_MS = 10 * 60 * 1000;
export const ACTION_COOLDOWN_MS = 30000;

export function computeNextDelay(baseMs, maxMs, idleRounds) {
  const safeBase = Number.isFinite(baseMs) && baseMs > 0 ? baseMs : 4000;
  const safeMax = Number.isFinite(maxMs) && maxMs >= safeBase ? maxMs : safeBase;
  const rounds = Math.max(0, Math.min(5, Number(idleRounds) || 0));
  return Math.min(safeMax, safeBase * (2 ** rounds));
}

export function createPendingDeduper(ttlMs = PENDING_DEDUP_TTL_MS, now = () => Date.now()) {
  const seen = new Map();
  return {
    shouldNotify(id) {
      const key = id == null ? '' : String(id);
      if (!key) return false;
      const at = now();
      const previous = seen.get(key);
      if (previous && at - previous < ttlMs) return false;
      seen.set(key, at);
      return true;
    },
    forget(id) {
      if (id == null) seen.clear();
      else seen.delete(String(id));
    },
    clear() {
      seen.clear();
    },
    size() {
      return seen.size;
    },
  };
}

export function createCooldown(cooldownMs = ACTION_COOLDOWN_MS, now = () => Date.now()) {
  let until = 0;
  return {
    remaining() {
      return Math.max(0, until - now());
    },
    active() {
      return this.remaining() > 0;
    },
    start() {
      until = now() + cooldownMs;
      return cooldownMs;
    },
    reset() {
      until = 0;
    },
  };
}
