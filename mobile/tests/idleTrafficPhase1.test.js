import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');

describe('Phase 1 idle-traffic guards', () => {
  it('AuthContext no longer schedules a 60s refresh interval', () => {
    const src = read('../src/core/auth/AuthContext.tsx');
    assert.doesNotMatch(src, /setInterval\(\(\) => \{ if \(AppState\.currentState === 'active'\) void retry\(\); \}, 60_000\)/);
    assert.doesNotMatch(src, /60_000/);
  });

  it('AuthContext restores on background->active without polling', () => {
    const src = read('../src/core/auth/AuthContext.tsx');
    assert.match(src, /AppState\.addEventListener\('change'/);
    assert.match(src, /if \(state === 'active'\) void retry\(\)/);
  });

  it('autoSync uses a 5-minute foreground interval', () => {
    const src = read('../src/core/sync/autoSync.ts');
    assert.match(src, /FOREGROUND_SYNC_INTERVAL_MS = 300_000/);
  });

  it('transport checks pending outbox before pushing', () => {
    const src = read('../src/core/sync/transport.ts');
    assert.match(src, /hasPendingOutbox\(userId\)/);
    assert.match(src, /if \(await hasPendingOutbox\(userId\)\)/);
  });

  it('outbox exports hasPendingOutbox', () => {
    const src = read('../src/core/sync/outbox.ts');
    assert.match(src, /export async function hasPendingOutbox/);
  });

  it('pending login polling values unchanged', () => {
    const policy = read('../src/core/push/pollingPolicy.js');
    assert.match(policy, /PENDING_POLL_INTERVAL_MS = 4000/);
    assert.match(policy, /PENDING_POLL_MAX_BACKOFF_MS = 30000/);
    assert.match(policy, /STATUS_POLL_INTERVAL_MS = 2500/);
  });

  it('AdminLayout ticks check visibility', () => {
    const src = read('../../frontend/src/components/layout/AdminLayout.jsx');
    assert.match(src, /document\.visibilityState !== 'visible'/);
    assert.match(src, /visibilitychange/);
  });

  it('backend auth cache TTL increased to 30s', () => {
    const src = read('../../backend/src/middlewares/auth.middleware.js');
    assert.match(src, /setCachedJson\(cacheKey, state, 30\)/);
  });
});