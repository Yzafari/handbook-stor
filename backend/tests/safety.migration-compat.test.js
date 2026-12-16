import test from 'node:test';
import assert from 'node:assert/strict';
import { mock } from 'node:test';

const calls = {};
const prisma = {
  safetyMessage: {
    create: async (args) => {
      calls.create = args;
      return { id: 'msg-1', ...args.data };
    },
    findMany: async (args) => {
      calls.findMany = args;
      return [];
    },
    findUnique: async (args) => {
      calls.findUnique = args;
      return { id: 'msg-1' };
    },
    update: async (args) => {
      calls.update = args;
      return { id: 'msg-1', ...args.data };
    },
  },
};

mock.module('../src/config/database.js', {
  defaultExport: prisma,
  namedExports: { prisma },
});

const {
  createSafetyMessage,
  listSafetyMessages,
  moderateSafetyMessage,
  safetyMessageSelect,
} = await import('../src/services/safety.service.js');

test('SAFETY_METADATA_ENABLED=false never selects or writes the new columns', async () => {
  for (const key of Object.keys(calls)) delete calls[key];
  process.env.SAFETY_METADATA_ENABLED = 'false';

  const select = safetyMessageSelect();
  assert.equal('location' in select, false);
  assert.equal('videoUrl' in select, false);

  await createSafetyMessage('user-1', {
    text: 'پیام تست',
    recordNo: 'R-1',
    location: 'منطقه ۱',
    videoUrl: 'https://example.com/v.mp4',
  });
  assert.equal('location' in calls.create.data, false);
  assert.equal('videoUrl' in calls.create.data, false);
  assert.equal('location' in calls.create.select, false);
  assert.equal('videoUrl' in calls.create.select, false);

  await listSafetyMessages({ status: 'pending' });
  assert.equal('location' in calls.findMany.select, false);
  assert.equal('videoUrl' in calls.findMany.select, false);

  await moderateSafetyMessage('msg-1', 'APPROVED', 'admin-1', 'تأیید شد');
  assert.equal('location' in calls.findUnique.select, false);
  assert.equal('videoUrl' in calls.findUnique.select, false);
  assert.equal('location' in calls.update.select, false);
  assert.equal('videoUrl' in calls.update.select, false);
  assert.equal(calls.update.data.reviewNote, 'تأیید شد');
});

test('SAFETY_METADATA_ENABLED=true persists and selects location and videoUrl', async () => {
  for (const key of Object.keys(calls)) delete calls[key];
  process.env.SAFETY_METADATA_ENABLED = 'true';

  const select = safetyMessageSelect();
  assert.equal(select.location, true);
  assert.equal(select.videoUrl, true);

  await createSafetyMessage('user-1', {
    text: 'پیام تست',
    location: 'منطقه ۲',
    videoUrl: 'https://example.com/v.mp4',
  });
  assert.equal(calls.create.data.location, 'منطقه ۲');
  assert.equal(calls.create.data.videoUrl, 'https://example.com/v.mp4');
  assert.equal(calls.create.select.location, true);
  assert.equal(calls.create.select.videoUrl, true);

  await listSafetyMessages({});
  assert.equal(calls.findMany.select.location, true);
  assert.equal(calls.findMany.select.videoUrl, true);

  process.env.SAFETY_METADATA_ENABLED = 'false';
});
