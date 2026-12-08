import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SAFETY_MESSAGES,
  detectSafetyTopic,
  normalizePersian,
  pickSafetyMessage,
} from '../src/features/safety/safetyMessages.ts';

test('operation description selects the matching safety topic', () => {
  assert.equal(detectSafetyTopic('حفاری چاله برای پایه بتنی'), 'excavation');
  assert.equal(detectSafetyTopic('مانور و قطع فیدر فشار متوسط'), 'electrical');
  assert.equal(detectSafetyTopic('تعویض مقره روی پایه'), 'height');
  assert.equal(detectSafetyTopic('جوشکاری ساپورت با سنگ‌زنی'), 'hotWork');
  assert.equal(detectSafetyTopic('کار در خیابان اصلی و ترافیک شب'), 'traffic');
  assert.equal(detectSafetyTopic('کار در باران و رعد و برق'), 'weather');
});

test('unknown or empty descriptions fall back to the general topic', () => {
  assert.equal(detectSafetyTopic(''), 'general');
  assert.equal(detectSafetyTopic('   '), 'general');
  assert.equal(detectSafetyTopic('جلسه هماهنگی اداری'), 'general');
});

test('Persian spelling variants still match keywords', () => {
  assert.equal(normalizePersian('حفاري'), normalizePersian('حفاری'));
  assert.equal(normalizePersian('كابل'), normalizePersian('کابل'));
  assert.equal(detectSafetyTopic('حفاري چاله'), 'excavation');
});

test('picked message belongs to the detected topic', () => {
  const picked = pickSafetyMessage('حفاری چاله', () => 0);
  assert.equal(picked.topic, 'excavation');
  assert.equal(picked.message.topic, 'excavation');
  assert.equal(picked.channel, 'text');
  assert.ok(picked.message.title.length > 0);
});

test('random choice varies the message and the presentation channel', () => {
  const first = pickSafetyMessage('حفاری چاله', () => 0);
  const last = pickSafetyMessage('حفاری چاله', () => 0.999);
  assert.notEqual(first.message.id, last.message.id);
  assert.equal(last.channel, 'poster');

  const audio = pickSafetyMessage('حفاری چاله', (() => {
    let call = 0;
    return () => (call++ === 0 ? 0 : 0.5);
  })());
  assert.equal(audio.channel, 'audio');
});

test('every topic has at least three messages and unique ids', () => {
  const ids = SAFETY_MESSAGES.map((message) => message.id);
  assert.equal(new Set(ids).size, ids.length);

  for (const topic of ['electrical', 'height', 'excavation', 'weather', 'traffic', 'hotWork', 'general']) {
    const count = SAFETY_MESSAGES.filter((message) => message.topic === topic).length;
    assert.ok(count >= 3, `${topic} needs at least three messages`);
  }
});

test('general messages are used when a topic has no message', () => {
  const picked = pickSafetyMessage('جلسه هماهنگی اداری', () => 0);
  assert.equal(picked.topic, 'general');
  assert.equal(picked.message.topic, 'general');
});
