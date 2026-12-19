import test from 'node:test';
import assert from 'node:assert/strict';
import { HybridRateLimitStore } from '../src/middlewares/rate-limit.store.js';

test('rate limit store uses a shared counter when Redis is available', async () => {
  const calls = [];
  const store = new HybridRateLimitStore('test', {
    increment: async (key, windowMs) => { calls.push([key, windowMs]); return { totalHits: 4, resetTime: new Date(Date.now() + windowMs) }; },
  });
  store.init({ windowMs: 30_000 });
  const result = await store.increment('client-a');
  assert.equal(result.totalHits, 4);
  assert.equal(calls[0][0], 'handbook:ratelimit:test:client-a');
  assert.equal(calls[0][1], 30_000);
});

test('requireShared store fails loudly with 503 instead of using a local fallback', async () => {
  for (const shared of [
    { increment: async () => null, decrement: async () => false, reset: async () => false },
    {
      increment: async () => { throw new Error('redis down'); },
      decrement: async () => { throw new Error('redis down'); },
      reset: async () => { throw new Error('redis down'); },
    },
  ]) {
    const store = new HybridRateLimitStore('chat-message', shared, { requireShared: true });
    store.init({ windowMs: 30_000 });
    await assert.rejects(
      () => store.increment('user-1'),
      (error) => error.status === 503 && error.code === 'RATE_LIMIT_STORE_UNAVAILABLE'
    );
    await assert.rejects(
      () => store.decrement('user-1'),
      (error) => error.status === 503 && error.code === 'RATE_LIMIT_STORE_UNAVAILABLE'
    );
    await assert.rejects(
      () => store.resetKey('user-1'),
      (error) => error.status === 503 && error.code === 'RATE_LIMIT_STORE_UNAVAILABLE'
    );
  }
});

test('requireShared store uses shared counters and does not keep local state', async () => {
  let hits = 0;
  const store = new HybridRateLimitStore('chat-message', {
    increment: async (key, windowMs) => ({ totalHits: ++hits, resetTime: new Date(Date.now() + windowMs) }),
    decrement: async () => true,
    reset: async () => true,
  }, { requireShared: true });
  store.init({ windowMs: 30_000 });
  assert.equal((await store.increment('user-1')).totalHits, 1);
  assert.equal((await store.increment('user-1')).totalHits, 2);
  await store.decrement('user-1');
  await store.resetKey('user-1');
  assert.equal(store.local.size, 0);
});

test('rate limit store falls back locally and expires its counter window', async () => {
  const store = new HybridRateLimitStore('test', { increment: async () => null });
  store.init({ windowMs: 10 });
  assert.equal((await store.increment('client-a')).totalHits, 1);
  assert.equal((await store.increment('client-a')).totalHits, 2);
  await new Promise(resolve => setTimeout(resolve, 15));
  assert.equal((await store.increment('client-a')).totalHits, 1);
  await store.resetKey('client-a');
  assert.equal((await store.increment('client-a')).totalHits, 1);
});
