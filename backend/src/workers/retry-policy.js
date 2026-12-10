/**
 * Shared retry/heartbeat policy for the document and OCR workers.
 * Pure functions so the timing rules can be unit-tested without starting a loop.
 */

export function retryDelayMs(attempts, { baseMs = 20_000, capMs = 30 * 60 * 1000 } = {}) {
  const attempt = Math.max(1, Number(attempts) || 1);
  return Math.min(capMs, baseMs * 2 ** (attempt - 1));
}

export function workerRestartDelayMs(attempt, { baseMs = 1_000, capMs = 30_000 } = {}) {
  const value = Math.max(1, Number(attempt) || 1);
  return Math.min(capMs, baseMs * 2 ** (value - 1));
}

/** A transient DB error must not end the heartbeat; give up after N in a row. */
export function shouldStopHeartbeat(consecutiveFailures, limit = 3) {
  return Number(consecutiveFailures) >= limit;
}