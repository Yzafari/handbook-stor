import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeLinemanProfile } from '../src/modules/lineman/lineman.profile.js';

const NOW = 1_800_000_000_000;

test('a full profile is kept as sent', () => {
  const profile = sanitizeLinemanProfile({
    level: 42,
    totalScore: 1234,
    coins: 80,
    deathStreak: 2,
    inventory: ['outfit_default', 'outfit_neon', 'glove_gold'],
    equipped: { outfit: 'outfit_neon', glove: 'glove_gold' },
    settings: { music: true, voice: false },
    updatedAt: NOW,
  }, NOW);

  assert.deepEqual(profile, {
    level: 42,
    totalScore: 1234,
    coins: 80,
    deathStreak: 2,
    inventory: ['outfit_default', 'outfit_neon', 'glove_gold'],
    equipped: { outfit: 'outfit_neon', glove: 'glove_gold' },
    settings: { music: true, voice: false },
    updatedAt: NOW,
  });
});

test('numbers are bounded integers and invalid values fall back to defaults', () => {
  const profile = sanitizeLinemanProfile({
    level: 99999,
    totalScore: -5,
    coins: 'not-a-number',
    deathStreak: 7,
    updatedAt: 12.9,
  }, NOW);

  assert.equal(profile.level, 1000);
  assert.equal(profile.totalScore, 0);
  assert.equal(profile.coins, 0);
  assert.equal(profile.deathStreak, 2);
  assert.equal(profile.updatedAt, 12);

  const missing = sanitizeLinemanProfile({}, NOW);
  assert.equal(missing.level, 1);
  assert.equal(missing.totalScore, 0);
  assert.equal(missing.coins, 0);
  assert.equal(missing.deathStreak, 0);
  assert.equal(missing.updatedAt, NOW);
});

test('a client clock that runs ahead cannot pin the profile in the future', () => {
  assert.equal(sanitizeLinemanProfile({ updatedAt: NOW + 3_600_000 }, NOW).updatedAt, NOW + 60_000);
  assert.equal(sanitizeLinemanProfile({ updatedAt: 0 }, NOW).updatedAt, 0);
});

test('inventory keeps only well-formed unique ids and always contains the default outfit', () => {
  const profile = sanitizeLinemanProfile({
    inventory: ['glove_gold', 'glove_gold', 'Bad Id!', 12, null, 'helmet_red', '<script>'],
  }, NOW);

  assert.deepEqual(profile.inventory, ['outfit_default', 'glove_gold', 'helmet_red']);
  assert.deepEqual(sanitizeLinemanProfile({ inventory: 'nope' }, NOW).inventory, ['outfit_default']);
  assert.equal(sanitizeLinemanProfile({ inventory: Array.from({ length: 500 }, (_, i) => `item_${i}`) }, NOW).inventory.length, 200);
});

test('equipped keeps known slots only when the item is owned', () => {
  // Parsed from JSON so `__proto__` is an own property, as it would be in a request body.
  const equipped = JSON.parse('{"helmet":"helmet_red","glove":"glove_gold","boots":"boots_x","outfit":5,"__proto__":{"polluted":true}}');
  const profile = sanitizeLinemanProfile({ inventory: ['outfit_default', 'helmet_red'], equipped }, NOW);

  assert.deepEqual(profile.equipped, { helmet: 'helmet_red' });
  assert.equal({}.polluted, undefined);
  assert.deepEqual(sanitizeLinemanProfile({ equipped: ['helmet_red'] }, NOW).equipped, {});
});

test('settings accept booleans only and the account name is never stored', () => {
  const profile = sanitizeLinemanProfile({
    name: 'someone else',
    token: 'stolen',
    settings: { music: 'yes', voice: true },
  }, NOW);

  assert.deepEqual(profile.settings, { music: false, voice: true });
  assert.equal('name' in profile, false);
  assert.equal('token' in profile, false);
});

test('a body that is not an object is rejected instead of resetting progress', () => {
  for (const input of [null, undefined, 'text', 42, [], true]) {
    assert.equal(sanitizeLinemanProfile(input, NOW), null);
  }
});
