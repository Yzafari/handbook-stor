import test from 'node:test';
import assert from 'node:assert/strict';
import { createSafetyService, SAFETY_STORAGE_AREAS } from '../src/features/safety/safetyService.ts';

function createMemoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    async read(area, fallback) {
      return area in data ? data[area] : fallback;
    },
    async write(area, value) {
      data[area] = value;
    },
  };
}

const VIDEOS = [
  { id: 'v1', title: 'ویدیوی اول', date: '۱۴۰۴/۰۹/۰۱', likes: 5, comments: [] },
];

test('the given videos carry the stored likes and comments', async () => {
  const storage = createMemoryStorage({
    [SAFETY_STORAGE_AREAS.likes]: { v1: { liked: true, count: 6 } },
    [SAFETY_STORAGE_AREAS.comments]: [
      { id: 'c1', videoId: 'v1', text: 'قدیمی', createdAt: '2026-01-01T10:00:00.000Z' },
      { id: 'c2', videoId: 'v1', text: 'جدید', createdAt: '2026-01-02T10:00:00.000Z' },
      { id: 'c3', videoId: 'v2', text: 'ویدیوی دیگر', createdAt: '2026-01-03T10:00:00.000Z' },
    ],
  });

  const [video] = await createSafetyService(storage).listVideos(VIDEOS);

  assert.equal(video.likes, 6);
  assert.equal(video.likedByMe, true);
  assert.deepEqual(video.comments.map((comment) => comment.id), ['c2', 'c1']);
});

test('likes toggle, persist and never drop below zero', async () => {
  const storage = createMemoryStorage();
  const service = createSafetyService(storage);

  assert.deepEqual(await service.setLike('v1', true), { liked: true, count: 1 });
  assert.deepEqual(await service.setLike('v1', true), { liked: true, count: 1 });
  assert.deepEqual(await service.setLike('v1', false), { liked: false, count: 0 });
  assert.deepEqual(await service.setLike('v1', false), { liked: false, count: 0 });

  const [video] = await createSafetyService(storage).listVideos([{ ...VIDEOS[0], likes: 0 }]);
  assert.equal(video.likes, 0);
  assert.equal(video.likedByMe, false);
});

test('a like starts from the base count when nothing is stored', async () => {
  const service = createSafetyService(createMemoryStorage());
  assert.deepEqual(await service.setLike('v1', true, 12), { liked: true, count: 13 });
  assert.deepEqual(await service.setLike('v1', false, 12), { liked: false, count: 12 });
});

test('comments are validated, stored newest first and survive a reload', async () => {
  const storage = createMemoryStorage();
  let tick = 0;
  const service = createSafetyService(storage, {
    createId: () => `id-${++tick}`,
    now: () => new Date(Date.UTC(2026, 0, 1, 0, tick)),
  });

  await assert.rejects(() => service.addComment('v1', { text: '   ' }), /الزامی/);
  await assert.rejects(() => service.addComment('v1', { text: 'x'.repeat(501) }), /۵۰۰/);
  await assert.rejects(() => service.addComment('v1', { authorName: 'n'.repeat(51), text: 'ok' }), /۵۰/);

  const first = await service.addComment('v1', { authorName: '  علی  ', text: '  نکتهٔ خوبی بود  ' });
  assert.equal(first.authorName, 'علی');
  assert.equal(first.text, 'نکتهٔ خوبی بود');
  assert.equal(first.videoId, 'v1');

  const second = await service.addComment('v1', { text: 'دوم' });
  assert.deepEqual((await service.listComments('v1')).map((comment) => comment.id), [second.id, first.id]);

  const reopened = createSafetyService(storage);
  assert.equal((await reopened.listComments('v1')).length, 2);
});

test('messages are validated, stored newest first and survive a reload', async () => {
  const storage = createMemoryStorage();
  let tick = 0;
  const service = createSafetyService(storage, {
    createId: () => `id-${++tick}`,
    now: () => new Date(Date.UTC(2026, 0, 1, 0, tick)),
  });

  await assert.rejects(() => service.sendMessage({ text: '' }), /الزامی/);

  const first = await service.sendMessage({ authorName: 'رضا', location: 'اصفهان', text: 'کمربند را ببندید' });
  const second = await service.sendMessage({ text: 'دوم' });

  assert.equal(first.location, 'اصفهان');
  assert.deepEqual((await service.listMessages()).map((message) => message.id), [second.id, first.id]);

  const reopened = createSafetyService(storage);
  assert.equal((await reopened.listMessages()).length, 2);
});

test('failed writes reject without changing the storage, so the UI can roll back', async () => {
  const storage = createMemoryStorage();
  const service = createSafetyService(storage, { failWrites: true });

  await assert.rejects(() => service.setLike('v1', true));
  await assert.rejects(() => service.addComment('v1', { text: 'سلام' }));
  await assert.rejects(() => service.sendMessage({ text: 'سلام' }));

  assert.equal(storage.data[SAFETY_STORAGE_AREAS.likes], undefined);
  assert.equal(storage.data[SAFETY_STORAGE_AREAS.comments], undefined);
  assert.equal(storage.data[SAFETY_STORAGE_AREAS.messages], undefined);
});

test('corrupt storage falls back to the empty state', async () => {
  const storage = createMemoryStorage({
    [SAFETY_STORAGE_AREAS.likes]: null,
    [SAFETY_STORAGE_AREAS.comments]: 'oops',
    [SAFETY_STORAGE_AREAS.messages]: { a: 1 },
  });
  const service = createSafetyService(storage);

  const [video] = await service.listVideos(VIDEOS);
  assert.equal(video.likes, 5);
  assert.equal(video.likedByMe, false);
  assert.deepEqual(video.comments, []);
  assert.deepEqual(await service.listMessages(), []);
});
