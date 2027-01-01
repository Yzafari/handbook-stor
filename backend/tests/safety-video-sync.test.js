import test from 'node:test';
import assert from 'node:assert/strict';
import { mock } from 'node:test';

const calls = {};
const prisma = {
  safetyVideoLike: {
    findUnique: async (args) => {
      calls.findUniqueLike = args;
      return calls._likeRow ?? null;
    },
    create: async (args) => {
      calls.createLike = args;
      return { id: 'like-1', ...args.data };
    },
    update: async (args) => {
      calls.updateLike = args;
      return { id: 'like-1', ...args.data };
    },
    count: async (args) => {
      calls.countLike = args;
      return calls._likeCount ?? 0;
    },
  },
  safetyVideoComment: {
    findMany: async (args) => {
      calls.findManyComment = args;
      return calls._comments ?? [];
    },
    create: async (args) => {
      calls.createComment = args;
      return { id: 'comment-1', createdAt: new Date('2026-01-01T00:00:00.000Z'), updatedAt: new Date('2026-01-01T00:00:00.000Z'), ...args.data };
    },
  },
};

mock.module('../src/config/database.js', {
  defaultExport: prisma,
  namedExports: { prisma },
});

const {
  getSafetyVideoLikeState,
  setSafetyVideoLike,
  listSafetyVideoComments,
  addSafetyVideoComment,
} = await import('../src/services/safety.service.js');

test('getSafetyVideoLikeState returns user liked flag and total count', async () => {
  for (const key of Object.keys(calls)) delete calls[key];
  calls._likeRow = { liked: true };
  calls._likeCount = 3;

  const state = await getSafetyVideoLikeState('user-1', 'video-1');
  assert.equal(state.liked, true);
  assert.equal(state.count, 3);
  assert.equal(calls.findUniqueLike.where.userId_videoId.userId, 'user-1');
  assert.equal(calls.findUniqueLike.where.userId_videoId.videoId, 'video-1');
});

test('setSafetyVideoLike updates existing row and returns new count', async () => {
  for (const key of Object.keys(calls)) delete calls[key];
  calls._likeRow = { id: 'like-existing' };
  calls._likeCount = 5;

  const state = await setSafetyVideoLike('user-1', 'video-1', false);
  assert.equal(state.liked, false);
  assert.equal(state.count, 5);
  assert.equal(calls.updateLike.data.liked, false);
  assert.equal(calls.updateLike.where.id, 'like-existing');
});

test('setSafetyVideoLike creates row when none exists', async () => {
  for (const key of Object.keys(calls)) delete calls[key];
  calls._likeRow = null;
  calls._likeCount = 1;

  const state = await setSafetyVideoLike('user-2', 'video-2', true);
  assert.equal(state.liked, true);
  assert.equal(state.count, 1);
  assert.equal(calls.createLike.data.userId, 'user-2');
  assert.equal(calls.createLike.data.videoId, 'video-2');
  assert.equal(calls.createLike.data.liked, true);
});

test('listSafetyVideoComments maps rows to comment shape', async () => {
  for (const key of Object.keys(calls)) delete calls[key];
  calls._comments = [
    { id: 'c1', videoId: 'video-1', authorName: 'Ali', text: 'hi', createdAt: new Date('2026-01-01T00:00:00.000Z'), updatedAt: new Date('2026-01-01T00:00:00.000Z'), user: { name: 'Ali' } },
  ];

  const comments = await listSafetyVideoComments('video-1');
  assert.equal(comments.length, 1);
  assert.equal(comments[0].id, 'c1');
  assert.equal(comments[0].authorName, 'Ali');
  assert.equal(comments[0].text, 'hi');
  assert.equal(typeof comments[0].createdAt, 'string');
});

test('addSafetyVideoComment validates text and persists', async () => {
  for (const key of Object.keys(calls)) delete calls[key];

  await assert.rejects(() => addSafetyVideoComment('user-1', 'video-1', { text: '' }), /الزامی/);

  const comment = await addSafetyVideoComment('user-1', 'video-1', { authorName: 'Reza', text: 'سلام' });
  assert.equal(comment.text, 'سلام');
  assert.equal(calls.createComment.data.userId, 'user-1');
  assert.equal(calls.createComment.data.videoId, 'video-1');
  assert.equal(calls.createComment.data.authorName, 'Reza');
  assert.equal(calls.createComment.data.text, 'سلام');
});