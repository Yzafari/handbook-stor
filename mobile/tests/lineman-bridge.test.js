import test from 'node:test';
import assert from 'node:assert/strict';
// Requires Node.js >= 22.18.0 for built-in TypeScript type stripping.
import { buildHostConfig, hostCall, parseHostMessage } from '../src/features/game/linemanBridge.ts';

test('the signed-in account name goes to the game and guests carry no identity', () => {
  assert.deepEqual(buildHostConfig({ id: 'u1', name: '  علی رضایی ' }), { name: 'علی رضایی', signedIn: true, userId: 'u1' });
  assert.deepEqual(buildHostConfig({ id: 'u2', name: '' }), { name: '', signedIn: true, userId: 'u2' });
  assert.deepEqual(buildHostConfig(null), { name: '', signedIn: false, userId: '' });
});

test('only the known page messages are accepted', () => {
  assert.deepEqual(parseHostMessage('{"type":"ready"}'), { type: 'ready' });
  assert.deepEqual(parseHostMessage('{"type":"profile:load"}'), { type: 'profile:load' });
  assert.deepEqual(parseHostMessage('{"type":"profile:save","data":{"level":3},"seq":4}'), { type: 'profile:save', data: { level: 3 }, seq: 4 });

  for (const raw of ['', 'not json', 'null', '[]', '{"type":"profile:save","data":{}}', '{"type":"profile:save","seq":"4"}', '{"type":"navigate","url":"https://example.com"}', '42']) {
    assert.equal(parseHostMessage(raw), null, raw);
  }
});

test('host calls are plain calls on the page bridge and never throw when it is missing', () => {
  assert.equal(hostCall('flush'), 'window.LinemanHost&&window.LinemanHost.flush();true;');
  assert.equal(hostCall('init', { name: 'علی', signedIn: true, userId: 'u1' }), 'window.LinemanHost&&window.LinemanHost.init({"name":"علی","signedIn":true,"userId":"u1"});true;');
  assert.equal(hostCall('profile', null), 'window.LinemanHost&&window.LinemanHost.profile(null);true;');
  assert.equal(hostCall('saved', undefined, 2), 'window.LinemanHost&&window.LinemanHost.saved(null,2);true;');
});
