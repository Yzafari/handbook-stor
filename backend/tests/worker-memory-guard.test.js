import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MAX_OLD_SPACE_MB,
  workerMaxOldSpaceMb,
  workerNodeArgs,
  workerHeapRestartRatio,
  isHeapOverLimit,
  enforceHeapLimit,
  childProcessCommand,
} from '../src/workers/memory-guard.js';

test('the heap cap defaults to 512 MB and accepts a valid override', () => {
  assert.equal(workerMaxOldSpaceMb({}), DEFAULT_MAX_OLD_SPACE_MB);
  assert.equal(workerMaxOldSpaceMb({ WORKER_MAX_OLD_SPACE_MB: '256' }), 256);
  assert.deepEqual(workerNodeArgs({ WORKER_MAX_OLD_SPACE_MB: '256' }), ['--max-old-space-size=256']);
});

test('invalid or too-small caps fall back to the default', () => {
  assert.equal(workerMaxOldSpaceMb({ WORKER_MAX_OLD_SPACE_MB: '12' }), DEFAULT_MAX_OLD_SPACE_MB);
  assert.equal(workerMaxOldSpaceMb({ WORKER_MAX_OLD_SPACE_MB: 'abc' }), DEFAULT_MAX_OLD_SPACE_MB);
  assert.equal(workerMaxOldSpaceMb({ WORKER_MAX_OLD_SPACE_MB: '-64' }), DEFAULT_MAX_OLD_SPACE_MB);
});

test('the soft restart ratio is configurable within 0.5–0.99', () => {
  assert.equal(workerHeapRestartRatio({}), 0.9);
  assert.equal(workerHeapRestartRatio({ WORKER_HEAP_RESTART_RATIO: '0.75' }), 0.75);
  assert.equal(workerHeapRestartRatio({ WORKER_HEAP_RESTART_RATIO: '0.2' }), 0.9);
  assert.equal(workerHeapRestartRatio({ WORKER_HEAP_RESTART_RATIO: '1' }), 0.9);
  assert.equal(workerHeapRestartRatio({ WORKER_HEAP_RESTART_RATIO: 'nope' }), 0.9);
});

test('the heap ratio check uses used/limit and ignores malformed stats', () => {
  assert.equal(isHeapOverLimit({ used: 90, limit: 100 }, 0.9), true);
  assert.equal(isHeapOverLimit({ used: 89, limit: 100 }, 0.9), false);
  assert.equal(isHeapOverLimit({ used: 0, limit: 0 }, 0.9), false);
  assert.equal(isHeapOverLimit({ used: NaN, limit: 100 }, 0.9), false);
});

test('enforceHeapLimit logs and exits cleanly when over the ratio', () => {
  const logged = [];
  const exits = [];
  const handled = enforceHeapLimit({
    name: 'ocr',
    stats: { used: 95, limit: 100 },
    ratio: 0.9,
    log: (message) => logged.push(message),
    exit: (code) => exits.push(code),
  });

  assert.equal(handled, true);
  assert.deepEqual(exits, [1]);
  assert.match(logged[0], /\[ocr-worker\] heap at 95% of limit/);
});

test('enforceHeapLimit does nothing below the ratio', () => {
  const exits = [];
  const handled = enforceHeapLimit({
    name: 'ocr',
    stats: { used: 10, limit: 100 },
    ratio: 0.9,
    log: () => {},
    exit: (code) => exits.push(code),
  });

  assert.equal(handled, false);
  assert.deepEqual(exits, []);
});

test('native helpers get an address-space cap only on Linux when configured', () => {
  const unchanged = { file: 'tesseract', args: ['in.png', 'out'] };

  assert.deepEqual(
    childProcessCommand('tesseract', ['in.png', 'out'], { platform: 'win32', maxAddressSpaceMb: 512 }),
    unchanged,
  );
  assert.deepEqual(
    childProcessCommand('tesseract', ['in.png', 'out'], { platform: 'linux', maxAddressSpaceMb: 0 }),
    unchanged,
  );

  const capped = childProcessCommand('tesseract', ['in.png', 'out'], {
    platform: 'linux',
    maxAddressSpaceMb: 1024,
  });
  assert.equal(capped.file, 'prlimit');
  assert.deepEqual(capped.args, [
    `--as=${1024 * 1024 * 1024}`,
    '--',
    'tesseract',
    'in.png',
    'out',
  ]);
});