import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APARAT_CACHE_AREA,
  createAparatService,
  normalizeMediaUrl,
  parseAparatVideos,
  pickFileLink,
} from '../src/features/safety/AparatService.ts';

const API_URL = 'https://www.aparat.com/etc/api/videoByUser/username/test';
const NOW = 1_000_000;
const TTL_MS = 60_000;
const CACHED_VIDEO = { id: 'cached', title: 'کش', poster: '', videoUrl: 'https://cdn.example.com/c.mp4' };

function createStorage(initial = null) {
  let entry = initial;
  return {
    get entry() {
      return entry;
    },
    async read(area) {
      assert.equal(area, APARAT_CACHE_AREA);
      return entry;
    },
    async write(area, value) {
      assert.equal(area, APARAT_CACHE_AREA);
      entry = value;
    },
  };
}

function createService({ payload, storage = createStorage(), now = () => NOW, ttlMs = TTL_MS, failFetch = false }) {
  let calls = 0;
  const service = createAparatService({
    apiUrl: API_URL,
    ttlMs,
    now,
    storage,
    fetchJson: async (url) => {
      calls += 1;
      assert.equal(url, API_URL);
      if (failFetch) throw new Error('network down');
      return payload;
    },
  });
  return {
    service,
    get calls() {
      return calls;
    },
  };
}

const PAYLOAD = {
  videobyuser: [
    {
      uid: 'a1',
      title: 'ویدیوی اول',
      big_poster: 'https://static.example.com/a1.jpg',
      file_link: 'https://cdn.example.com/a1.mp4?wmsAuthSign=abc',
      duration: '125',
      send_date: '1404/09/01',
    },
    {
      uid: 'a2',
      title: 'ویدیوی دوم',
      big_poster: '//static.example.com/a2.jpg',
      file_link: 'http://cdn.example.com/a2.mp4',
    },
  ],
};

test('a string file_link and big_poster are read as they are', () => {
  const [first, second] = parseAparatVideos(PAYLOAD);

  assert.deepEqual(first, {
    id: 'a1',
    title: 'ویدیوی اول',
    poster: 'https://static.example.com/a1.jpg',
    videoUrl: 'https://cdn.example.com/a1.mp4?wmsAuthSign=abc',
    duration: 125,
    date: '1404/09/01',
  });
  // protocol-relative and http links are upgraded to https
  assert.equal(second.poster, 'https://static.example.com/a2.jpg');
  assert.equal(second.videoUrl, 'https://cdn.example.com/a2.mp4');
  assert.equal(second.duration, undefined);
  assert.equal(second.date, undefined);
});

test('a file_link list of qualities yields the last (highest) one', () => {
  const video = parseAparatVideos({
    videobyuser: [
      {
        uid: 'a1',
        title: 'ویدیو',
        big_poster: 'https://static.example.com/a1.jpg',
        file_link: [
          { profile: '360p', urls: ['https://cdn.example.com/360.mp4'] },
          { profile: '720p', urls: ['https://cdn.example.com/720.mp4'] },
        ],
      },
    ],
  })[0];

  assert.equal(video.videoUrl, 'https://cdn.example.com/720.mp4');
});

test('a file_link list of plain strings is accepted', () => {
  assert.equal(
    pickFileLink(['https://cdn.example.com/low.mp4', 'https://cdn.example.com/high.mp4']),
    'https://cdn.example.com/high.mp4'
  );
  assert.equal(pickFileLink('https://cdn.example.com/a.mp4'), 'https://cdn.example.com/a.mp4');
  assert.equal(pickFileLink(undefined), '');
});

test('file_link_all is the fallback when file_link is missing or unusable', () => {
  const video = parseAparatVideos({
    videobyuser: [
      {
        uid: 'a1',
        title: 'ویدیو',
        big_poster: 'https://static.example.com/a1.jpg',
        file_link: '',
        file_link_all: [{ profile: '480p', urls: ['https://cdn.example.com/480.mp4'] }],
      },
    ],
  })[0];

  assert.equal(video.videoUrl, 'https://cdn.example.com/480.mp4');
});

test('entries without an id or a playable link are skipped and duplicates collapse', () => {
  const videos = parseAparatVideos({
    videobyuser: [
      { uid: 'a1', title: 'اول', file_link: 'https://cdn.example.com/a1.mp4' },
      { uid: 'a1', title: 'تکراری', file_link: 'https://cdn.example.com/again.mp4' },
      { title: 'بدون شناسه', file_link: 'https://cdn.example.com/x.mp4' },
      { uid: 'a3', title: 'بدون لینک', big_poster: 'https://static.example.com/a3.jpg' },
      { uid: 'a4', title: 'لینک ناامن', file_link: 'javascript:alert(1)' },
      'not an object',
    ],
  });

  assert.deepEqual(videos.map((video) => video.id), ['a1']);
  assert.equal(videos[0].title, 'اول');
  assert.equal(videos[0].poster, '');
});

test('an unexpected payload is rejected instead of showing an empty channel', () => {
  assert.throws(() => parseAparatVideos({ error: 'not found' }), /ساختار/);
  assert.throws(() => parseAparatVideos(null), /ساختار/);
});

test('unsafe media links are rejected', () => {
  assert.equal(normalizeMediaUrl('javascript:alert(1)'), '');
  assert.equal(normalizeMediaUrl('file:///etc/passwd'), '');
  assert.equal(normalizeMediaUrl(42), '');
  assert.equal(normalizeMediaUrl('  https://cdn.example.com/a.mp4  '), 'https://cdn.example.com/a.mp4');
});

test('a fresh cache is used without calling Aparat', async () => {
  const storage = createStorage({ videos: [CACHED_VIDEO], fetchedAt: NOW - 1_000 });
  const api = createService({ payload: PAYLOAD, storage });

  const result = await api.service.getChannelVideos();

  assert.equal(result.source, 'cache');
  assert.equal(result.videos[0].id, 'cached');
  assert.equal(api.calls, 0);
});

test('a stale cache is replaced by a fresh response and written back', async () => {
  const storage = createStorage({ videos: [CACHED_VIDEO], fetchedAt: NOW - 15 * TTL_MS });
  const api = createService({ payload: PAYLOAD, storage });

  const result = await api.service.getChannelVideos();

  assert.equal(result.source, 'network');
  assert.equal(result.videos.length, 2);
  assert.equal(result.fetchedAt, NOW);
  assert.equal(api.calls, 1);
  assert.equal(storage.entry.fetchedAt, NOW);
  assert.equal(storage.entry.videos[0].id, 'a1');
});

test('force skips a fresh cache', async () => {
  const storage = createStorage({ videos: [CACHED_VIDEO], fetchedAt: NOW - 1_000 });
  const api = createService({ payload: PAYLOAD, storage });

  const result = await api.service.getChannelVideos({ force: true });

  assert.equal(result.source, 'network');
  assert.equal(api.calls, 1);
});

test('a failed request falls back to the stale cache', async () => {
  const storage = createStorage({ videos: [CACHED_VIDEO], fetchedAt: NOW - 15 * TTL_MS });
  const api = createService({ payload: PAYLOAD, storage, failFetch: true });

  const result = await api.service.getChannelVideos();

  assert.equal(result.source, 'stale-cache');
  assert.equal(result.videos[0].id, 'cached');
  assert.equal(api.calls, 1);
});

test('a failed request without a usable cache rejects', async () => {
  await assert.rejects(() => createService({ payload: PAYLOAD, failFetch: true }).service.getChannelVideos());
  await assert.rejects(() =>
    createService({
      payload: PAYLOAD,
      storage: createStorage({ videos: [], fetchedAt: NOW - 15 * TTL_MS }),
      failFetch: true,
    }).service.getChannelVideos()
  );
});

test('an empty channel is returned but never cached', async () => {
  const storage = createStorage();
  const api = createService({ payload: { videobyuser: [] }, storage });

  const result = await api.service.getChannelVideos();

  assert.deepEqual(result.videos, []);
  assert.equal(storage.entry, null);
});

test('a corrupt cache is ignored', async () => {
  const storage = createStorage({ videos: 'oops', fetchedAt: NOW - 1_000 });
  const api = createService({ payload: PAYLOAD, storage });

  const result = await api.service.getChannelVideos();

  assert.equal(result.source, 'network');
  assert.equal(api.calls, 1);
});

test('a cache write failure still returns the fresh videos', async () => {
  const storage = {
    async read() {
      return null;
    },
    async write() {
      throw new Error('storage full');
    },
  };
  const api = createService({ payload: PAYLOAD, storage });

  const result = await api.service.getChannelVideos();

  assert.equal(result.source, 'network');
  assert.equal(result.videos.length, 2);
});
