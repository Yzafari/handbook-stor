import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

const STAMP = 1_700_000_000_000;
const upsertCalls = [];
const findUniqueCalls = [];
const storedRow = {
  level: 12,
  totalScore: 340,
  coins: 26,
  deathStreak: 1,
  inventory: ['outfit_default', 'helmet_red'],
  equipped: { helmet: 'helmet_red' },
  settings: { music: true, voice: true },
  clientUpdatedAt: STAMP,
};

const fakePrisma = {
  linemanProfile: {
    findUnique: async (args) => { findUniqueCalls.push(args); return storedRow; },
    upsert: async (args) => { upsertCalls.push(args); return { ...storedRow, ...args.update }; },
  },
};

mock.module('../src/config/database.js', { defaultExport: fakePrisma, namedExports: { prisma: fakePrisma } });

const { getProfile, saveProfile } = await import('../src/modules/lineman/lineman.service.js');

test('getProfile reads the row of the signed-in user and maps the timestamp field', async () => {
  const profile = await getProfile('user-1');

  assert.deepEqual(findUniqueCalls.at(-1), { where: { userId: 'user-1' } });
  assert.deepEqual(profile, {
    level: 12,
    totalScore: 340,
    coins: 26,
    deathStreak: 1,
    inventory: ['outfit_default', 'helmet_red'],
    equipped: { helmet: 'helmet_red' },
    settings: { music: true, voice: true },
    updatedAt: STAMP,
  });
});

test('saveProfile upserts the sanitized profile for the signed-in user only', async () => {
  const profile = await saveProfile('user-2', {
    level: 7,
    totalScore: 10,
    coins: 4,
    deathStreak: 0,
    inventory: ['helmet_red'],
    equipped: { helmet: 'helmet_red' },
    settings: { music: false, voice: true },
    updatedAt: STAMP,
    token: 'must-not-be-stored',
  });

  const call = upsertCalls.at(-1);
  assert.deepEqual(call.where, { userId: 'user-2' });
  assert.deepEqual(call.create, {
    userId: 'user-2',
    level: 7,
    totalScore: 10,
    coins: 4,
    deathStreak: 0,
    inventory: ['outfit_default', 'helmet_red'],
    equipped: { helmet: 'helmet_red' },
    settings: { music: false, voice: true },
    clientUpdatedAt: STAMP,
  });
  const { userId, ...update } = call.create;
  assert.deepEqual(call.update, update);
  assert.equal('token' in call.create, false);
  assert.equal(profile.level, 7);
  assert.equal(profile.updatedAt, STAMP);
});

test('saveProfile rejects a body that is not an object without touching the database', async () => {
  const before = upsertCalls.length;

  await assert.rejects(
    () => saveProfile('user-3', 'not-an-object'),
    (error) => error.status === 400 && error.code === 'INVALID_LINEMAN_PROFILE',
  );

  assert.equal(upsertCalls.length, before);
});
