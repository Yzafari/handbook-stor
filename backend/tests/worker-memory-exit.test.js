import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const guardUrl = pathToFileURL(path.resolve(here, '../src/workers/memory-guard.js')).href;

function runNode(args, timeoutMs = 30_000) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { windowsHide: true });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`child did not exit within ${timeoutMs}ms`));
    }, timeoutMs);

    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('exit', (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal, stdout, stderr });
    });
  });
}

test('a worker over the heap ratio logs and exits with code 1 before doing more work', async () => {
  const script = `
    import { enforceHeapLimit } from ${JSON.stringify(guardUrl)};
    enforceHeapLimit({ name: 'ocr', stats: { used: 100, limit: 100 }, ratio: 0.9 });
    process.stdout.write('SHOULD_NOT_REACH');
  `;

  const result = await runNode(['--input-type=module', '-e', script]);

  assert.equal(result.code, 1);
  assert.match(result.stderr, /\[ocr-worker\] heap at 100% of limit; exiting for a clean restart/);
  assert.equal(result.stdout.includes('SHOULD_NOT_REACH'), false, 'work after the guard must not run');
});

test('the supervisor pattern can restart after such an exit', async () => {
  const script = `
    import { enforceHeapLimit } from ${JSON.stringify(guardUrl)};
    enforceHeapLimit({ name: 'document-index', stats: { used: 99, limit: 100 }, ratio: 0.9 });
  `;

  const first = await runNode(['--input-type=module', '-e', script]);
  const second = await runNode(['--input-type=module', '-e', script]);
  const restarted = await runNode(['-e', "console.log('restarted')"]);

  assert.equal(first.code, 1);
  assert.equal(second.code, 1);
  assert.equal(restarted.code, 0);
  assert.match(restarted.stdout, /restarted/);
});

test('--max-old-space-size really terminates a process that keeps allocating', async () => {
  const script = "const chunks = []; for (;;) chunks.push(new Array(1_000_000).fill(1));";

  const result = await runNode(['--max-old-space-size=64', '-e', script], 60_000);

  const exitedBadly = result.code !== 0 || Boolean(result.signal);
  assert.ok(exitedBadly, `expected a non-zero exit, got code=${result.code} signal=${result.signal}`);
  assert.match(result.stderr, /heap|out of memory/i);
});