import v8 from 'node:v8';

export const DEFAULT_MAX_OLD_SPACE_MB = 512;
export const MIN_MAX_OLD_SPACE_MB = 64;
export const DEFAULT_RESTART_RATIO = 0.9;

/** Soft threshold (0.5–0.99) that triggers a clean restart between jobs. */
export function workerHeapRestartRatio(env = process.env) {
  const parsed = Number(env?.WORKER_HEAP_RESTART_RATIO);
  if (!Number.isFinite(parsed) || parsed < 0.5 || parsed >= 1) {
    return DEFAULT_RESTART_RATIO;
  }
  return parsed;
}

/** Heap cap handed to each worker process (V8 old space, in MB). */
export function workerMaxOldSpaceMb(env = process.env) {
  const parsed = Number(env?.WORKER_MAX_OLD_SPACE_MB);
  if (!Number.isInteger(parsed) || parsed < MIN_MAX_OLD_SPACE_MB) {
    return DEFAULT_MAX_OLD_SPACE_MB;
  }
  return parsed;
}

export function workerNodeArgs(env = process.env) {
  return [`--max-old-space-size=${workerMaxOldSpaceMb(env)}`];
}

export function heapStats() {
  const stats = v8.getHeapStatistics();
  return { used: stats.used_heap_size, limit: stats.heap_size_limit };
}

export function isHeapOverLimit({ used, limit } = {}, ratio = workerHeapRestartRatio()) {
  if (!Number.isFinite(used) || !Number.isFinite(limit) || limit <= 0) return false;
  return used / limit >= ratio;
}

/**
 * Exits the worker cleanly before V8 aborts on a hard OOM. The supervisor sees a
 * normal non-zero exit and restarts the worker with backoff, so one bad file
 * cannot take the container down.
 */
export function enforceHeapLimit({
  name = 'worker',
  stats = heapStats(),
  ratio = workerHeapRestartRatio(),
  log = (message) => process.stderr.write(`${message}\n`),
  exit = (code) => process.exit(code),
} = {}) {
  if (!isHeapOverLimit(stats, ratio)) return false;
  const percent = Math.round((stats.used / stats.limit) * 100);
  log(`[${name}-worker] heap at ${percent}% of limit; exiting for a clean restart`);
  exit(1);
  return true;
}

/**
 * Optional OS-level address-space cap for the native helpers (tesseract,
 * ocrmypdf, poppler). Linux only, and disabled unless WORKER_CHILD_MAX_AS_MB is
 * set, because it relies on `prlimit` from util-linux being installed.
 */
export function childProcessCommand(file, args, { maxAddressSpaceMb, platform = process.platform } = {}) {
  const mb = Number(maxAddressSpaceMb);
  if (platform !== 'linux' || !Number.isFinite(mb) || mb <= 0) {
    return { file, args };
  }
  return {
    file: 'prlimit',
    args: [`--as=${Math.floor(mb) * 1024 * 1024}`, '--', file, ...args],
  };
}