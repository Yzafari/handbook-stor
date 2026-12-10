import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { workerRestartDelayMs } from './retry-policy.js';
import { workerNodeArgs } from './memory-guard.js';

const directory = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = ['document-index.worker.js', 'ocr.worker.js'];
const MAX_RESTARTS = 5;

let stopping = false;
let exitCode = 0;
let pending = SCRIPTS.length;
const restarts = new Map();
const children = new Map();

function finishIfDone() {
  if (pending === 0) process.exit(exitCode);
}

function stop(signal) {
  if (stopping) return;
  stopping = true;
  for (const child of children.values()) {
    if (child.exitCode === null && !child.killed) child.kill(signal);
  }
  // Children that ignore the signal must not keep the container alive forever.
  setTimeout(() => process.exit(exitCode), 10_000).unref?.();
}

function startWorker(script) {
  const child = spawn(process.execPath, [...workerNodeArgs(), path.join(directory, script)], {
    stdio: 'inherit',
    env: process.env,
  });
  children.set(script, child);

  child.on('error', (error) => {
    process.stderr.write(`[worker-supervisor] ${script}: ${error.message}\n`);
  });

  child.on('exit', (code, signal) => {
    if (stopping) {
      pending -= 1;
      finishIfDone();
      return;
    }

    const attempt = (restarts.get(script) ?? 0) + 1;
    restarts.set(script, attempt);

    if (attempt > MAX_RESTARTS) {
      process.stderr.write(
        `[worker-supervisor] ${script} exited ${MAX_RESTARTS} times; shutting down\n`,
      );
      exitCode = 1;
      stop('SIGTERM');
      return;
    }

    const delay = workerRestartDelayMs(attempt);
    process.stderr.write(
      `[worker-supervisor] ${script} exited (code=${code} signal=${signal}); ` +
        `restarting in ${delay}ms (${attempt}/${MAX_RESTARTS})\n`,
    );
    // Keep this timer referenced: if both workers die at once, an unref'd timer
    // would let the supervisor exit before the restart happens.
    setTimeout(() => {
      if (!stopping) startWorker(script);
    }, delay);
  });
}

process.on('SIGINT', () => stop('SIGINT'));
process.on('SIGTERM', () => stop('SIGTERM'));

// Each worker is independent: a crash in OCR restarts only OCR, while document
// indexing keeps running.
for (const script of SCRIPTS) startWorker(script);