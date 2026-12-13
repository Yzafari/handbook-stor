import test from 'node:test';
import assert from 'node:assert/strict';
import { getSafetyMessage } from '../src/features/safety/safetyMessageService.ts';
import { SAFETY_MESSAGES } from '../src/features/safety/safetyMessages.ts';

test('a blank description gets no message', async () => {
  assert.equal(await getSafetyMessage(''), null);
  assert.equal(await getSafetyMessage('   '), null);
});

test('the message belongs to the detected topic and is stable', async () => {
  const first = await getSafetyMessage('تعویض مقره روی پایه');
  const second = await getSafetyMessage('تعویض مقره روی پایه');

  assert.deepEqual(first, second);
  assert.equal(first.topic, 'height');
  assert.equal(first.topicLabel, 'کار در ارتفاع و روی پایه');
  assert.ok(
    SAFETY_MESSAGES.some(
      (message) => message.topic === 'height' && message.title === first.title && message.text === first.text
    ),
    'the advice must come from the catalogue'
  );
});

test('a description without a known keyword falls back to the general message', async () => {
  const advice = await getSafetyMessage('جلسه هماهنگی اداری');
  assert.equal(advice.topic, 'general');
  assert.equal(advice.topicLabel, 'عملیات عمومی');
});

test('Persian spelling variants still select the right topic', async () => {
  const advice = await getSafetyMessage('حفاري چاله براي پايه بتني');
  assert.equal(advice.topic, 'excavation');
});
