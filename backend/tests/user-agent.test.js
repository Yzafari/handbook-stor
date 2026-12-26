import test from 'node:test';
import assert from 'node:assert/strict';
import { parseUserAgent, buildReadableDevice } from '../src/utils/user-agent.util.js';

test('parses iPhone Safari user agent', () => {
  const info = parseUserAgent(
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1',
  );
  assert.equal(info.deviceModel, 'iPhone');
  assert.equal(info.platform, 'mobile');
  assert.equal(info.os, 'iOS 17.2');
  assert.equal(info.browser, 'Safari 17');
});

test('parses Android Chrome user agent', () => {
  const info = parseUserAgent(
    'Mozilla/5.0 (Linux; Android 14; SM-S911B Build/UP1A.231005.007) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
  );
  assert.equal(info.deviceModel, 'SM-S911B');
  assert.equal(info.platform, 'mobile');
  assert.equal(info.os, 'Android 14');
  assert.equal(info.browser, 'Chrome 120');
});

test('parses Windows Chrome user agent as desktop', () => {
  const info = parseUserAgent(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  );
  assert.equal(info.deviceModel, null);
  assert.equal(info.platform, 'desktop');
  assert.equal(info.os, 'Windows 10/11');
  assert.equal(info.browser, 'Chrome 120');
});

test('unknown or missing user agent is handled safely', () => {
  assert.deepEqual(parseUserAgent(undefined), {
    deviceModel: null,
    platform: 'unknown',
    os: null,
    browser: null,
  });
  assert.equal(buildReadableDevice(parseUserAgent('')), 'Unknown device');
  assert.equal(
    buildReadableDevice({ deviceModel: 'SM-S911B', os: 'Android 14', browser: 'Chrome 120', platform: 'mobile' }),
    'SM-S911B - Android 14 - Chrome 120',
  );
});
