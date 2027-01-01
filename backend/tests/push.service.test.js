import test from 'node:test';
import assert from 'node:assert/strict';

import * as pushService from '../src/services/push.service.js';

test('sendPushToUsers returns zero counts for empty input', async () => {
  const result = await pushService.sendPushToUsers([], {});
  assert.equal(result.success, 0);
  assert.equal(result.failed, 0);
});

test('sendPushToUsers handles null/undefined input', async () => {
  const result = await pushService.sendPushToUsers(null, {});
  assert.equal(result.success, 0);
  assert.equal(result.failed, 0);
});

test('sendPushToUser delegates to sendPushToUsers', async () => {
  const result = await pushService.sendPushToUser('user-1', { title: 't', body: 'b' });
  assert.ok(typeof result.success === 'number');
  assert.ok(typeof result.failed === 'number');
});
