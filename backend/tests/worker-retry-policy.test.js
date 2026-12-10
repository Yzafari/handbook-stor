import test from 'node:test';
import assert from 'node:assert/strict';
import {
  retryDelayMs,
  workerRestartDelayMs,
  shouldStopHeartbeat,
} from '../src/workers/retry-policy.js';

test('retry delay grows exponentially and is capped', () => {
  assert.equal(retryDelayMs(1), 20_000);
  assert.equal(retryDelayMs(2), 40_000);
  assert.equal(retryDelayMs(3), 80_000);
  assert.equal(retryDelayMs(50), 30 * 60 * 1000);
});

test('retry delay honours the per-worker base and cap', () => {
  assert.equal(retryDelayMs(1, { baseMs: 30_000, capMs: 60 * 60 * 1000 }), 30_000);
  assert.equal(retryDelayMs(3, { baseMs: 30_000, capMs: 60 * 60 * 1000 }), 120_000);
});

test('supervisor restart backoff starts at one second and stops at 30s', () => {
  assert.equal(workerRestartDelayMs(1), 1_000);
  assert.equal(workerRestartDelayMs(2), 2_000);
  assert.equal(workerRestartDelayMs(10), 30_000);
});

test('heartbeat tolerates isolated failures and gives up after three', () => {
  assert.equal(shouldStopHeartbeat(0), false);
  assert.equal(shouldStopHeartbeat(1), false);
  assert.equal(shouldStopHeartbeat(2), false);
  assert.equal(shouldStopHeartbeat(3), true);
  assert.equal(shouldStopHeartbeat(10, 5), true);
});