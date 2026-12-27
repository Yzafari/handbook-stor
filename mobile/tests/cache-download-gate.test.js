import test from 'node:test';
import assert from 'node:assert/strict';
import {
  setCacheDownloadsBlocked,
  isCacheDownloadBlocked,
  getCacheDownloadBlockedMessage,
  assertCacheDownloadAllowed,
  resetCacheDownloadGate,
} from '../src/core/offline/cacheDownloadGate.ts';

test('cache downloads are allowed by default', () => {
  resetCacheDownloadGate();
  assert.equal(isCacheDownloadBlocked(), false);
  assert.doesNotThrow(() => assertCacheDownloadAllowed());
});

test('blocking throws with the Persian message', () => {
  resetCacheDownloadGate();
  setCacheDownloadsBlocked(true);
  assert.equal(isCacheDownloadBlocked(), true);
  assert.throws(() => assertCacheDownloadAllowed(), /اشتراک منقضی/);
  assert.match(getCacheDownloadBlockedMessage(), /اشتراک منقضی/);
});

test('unblocking restores downloads', () => {
  setCacheDownloadsBlocked(true);
  setCacheDownloadsBlocked(false);
  assert.equal(isCacheDownloadBlocked(), false);
  assert.doesNotThrow(() => assertCacheDownloadAllowed());
});