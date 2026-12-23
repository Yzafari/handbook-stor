import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  computeNextDelay,
  createPendingDeduper,
  createCooldown,
  PENDING_POLL_INTERVAL_MS,
  PENDING_POLL_MAX_BACKOFF_MS,
  STATUS_POLL_INTERVAL_MS,
  STATUS_POLL_MAX_BACKOFF_MS,
} from '../src/core/push/pollingPolicy.js';

describe('Web pending-login polling policy', () => {
  it('uses a 3-5s active interval and grows with idle backoff', () => {
    assert.ok(PENDING_POLL_INTERVAL_MS >= 3000 && PENDING_POLL_INTERVAL_MS <= 5000);
    assert.equal(computeNextDelay(PENDING_POLL_INTERVAL_MS, PENDING_POLL_MAX_BACKOFF_MS, 0), PENDING_POLL_INTERVAL_MS);
    assert.equal(computeNextDelay(PENDING_POLL_INTERVAL_MS, PENDING_POLL_MAX_BACKOFF_MS, 1), PENDING_POLL_INTERVAL_MS * 2);
    assert.equal(computeNextDelay(PENDING_POLL_INTERVAL_MS, PENDING_POLL_MAX_BACKOFF_MS, 10), PENDING_POLL_MAX_BACKOFF_MS);
  });

  it('does not exceed the max backoff for status polling', () => {
    assert.ok(STATUS_POLL_INTERVAL_MS >= 1000 && STATUS_POLL_INTERVAL_MS <= 5000);
    assert.equal(computeNextDelay(STATUS_POLL_INTERVAL_MS, STATUS_POLL_MAX_BACKOFF_MS, 99), STATUS_POLL_MAX_BACKOFF_MS);
  });

  it('deduplicates repeated pending requests during TTL', () => {
    let clock = 1000;
    const dedupe = createPendingDeduper(5000, () => clock);
    assert.equal(dedupe.shouldNotify('pending-1'), true);
    assert.equal(dedupe.shouldNotify('pending-1'), false);
    assert.equal(dedupe.shouldNotify('pending-2'), true);
    clock += 6000;
    assert.equal(dedupe.shouldNotify('pending-1'), true);
  });

  it('enforces an anti-MFA-fatigue cooldown between actions', () => {
    let clock = 1000;
    const cooldown = createCooldown(30000, () => clock);
    assert.equal(cooldown.active(), false);
    cooldown.start();
    assert.equal(cooldown.active(), true);
    assert.equal(cooldown.remaining(), 30000);
    clock += 15000;
    assert.equal(cooldown.remaining(), 15000);
    clock += 20000;
    assert.equal(cooldown.active(), false);
    cooldown.start();
    cooldown.reset();
    assert.equal(cooldown.active(), false);
  });
});

describe('Native-only module guards on web', () => {
  const read = (relative) => fs.readFileSync(new URL(relative, import.meta.url), 'utf8');

  it('push modules do not import expo-notifications at top level', () => {
    const bootstrap = read('../src/core/push/PushBootstrap.tsx');
    const notifications = read('../src/core/push/pushNotifications.ts');
    const bridge = read('../src/core/push/notificationBridge.ts');
    const financial = read('../src/features/technical-tools/tools/financial/FinancialToolScreen.tsx');
    for (const source of [bootstrap, notifications, bridge, financial]) {
      assert.doesNotMatch(source, /^import\s+.*from\s+['"]expo-notifications['"]/m);
    }
    assert.match(notifications, /Platform\.OS === 'web'/);
  });

  it('local auth guards the web platform before native calls', () => {
    const localAuth = read('../src/core/security/localAuth.ts');
    assert.doesNotMatch(localAuth, /^import\s+.*from\s+['"]expo-local-authentication['"]/m);
    assert.match(localAuth, /if \(Platform\.OS === 'web'\)/);
  });

  it('secure storage adapters fall back to IndexedDB/localStorage on web', () => {
    const secureStorage = read('../src/core/security/secureStorage.ts');
    assert.match(secureStorage, /indexedDB/);
    assert.match(secureStorage, /localStorage/);
    assert.match(secureStorage, /expo-secure-store/);
  });

  it('device keys sign with WebCrypto on web and keep RSA-2048 SHA-256', () => {
    const deviceKeys = read('../src/core/security/deviceKeys.ts');
    assert.match(deviceKeys, /RSASSA-PKCS1-v1_5/);
    assert.match(deviceKeys, /subtle\.sign/);
    assert.match(deviceKeys, /modulusLength:\s*2048/);
    assert.match(deviceKeys, /hash:\s*'SHA-256'/);
  });
});

