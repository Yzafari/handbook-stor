import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_NAME_LENGTH,
  MAX_TEXT_LENGTH,
  cleanText,
  formatDuration,
  formatRelativeTime,
  toFaDigits,
  validateCommentInput,
  validateMessageInput,
} from '../src/features/safety/safetyText.ts';

test('digits are converted to Persian', () => {
  assert.equal(toFaDigits(12), '۱۲');
  assert.equal(toFaDigits('1404/12/0001'), '۱۴۰۴/۱۲/۰۰۰۱');
});

test('duration is shown as minutes:seconds', () => {
  assert.equal(formatDuration(125), '۲:۰۵');
  assert.equal(formatDuration(59), '۰:۵۹');
  assert.equal(formatDuration(3661), '۶۱:۰۱');
  assert.equal(formatDuration(0), '۰:۰۰');
  assert.equal(formatDuration(Number.NaN), '۰:۰۰');
});

test('cleanText removes control characters and collapses spaces', () => {
  assert.equal(cleanText('  سلام\u0000  دنیا \n'), 'سلام دنیا');
});

test('a comment needs text and respects both length limits', () => {
  assert.equal(validateCommentInput({ text: '   ' }).ok, false);
  assert.equal(validateCommentInput({ text: 'x'.repeat(MAX_TEXT_LENGTH + 1) }).ok, false);
  assert.equal(validateCommentInput({ authorName: 'n'.repeat(MAX_NAME_LENGTH + 1), text: 'ok' }).ok, false);

  const result = validateCommentInput({ authorName: '  علی  ', text: '  نکتهٔ خوبی بود  ' });
  assert.deepEqual(result, { ok: true, value: { authorName: 'علی', text: 'نکتهٔ خوبی بود' } });
});

test('an empty name or location is stored as undefined', () => {
  const result = validateMessageInput({ authorName: '   ', location: '', text: 'مراقب باشید' });
  assert.deepEqual(result, { ok: true, value: { authorName: undefined, location: undefined, text: 'مراقب باشید' } });
});

test('a message needs text', () => {
  const result = validateMessageInput({ text: '' });
  assert.equal(result.ok, false);
  assert.match(result.error, /الزامی/);
});

test('relative time is shown in Persian', () => {
  const now = new Date('2026-01-10T12:00:00.000Z');
  assert.equal(formatRelativeTime('2026-01-10T11:59:30.000Z', now), 'لحظاتی پیش');
  assert.equal(formatRelativeTime('2026-01-10T11:30:00.000Z', now), '۳۰ دقیقه پیش');
  assert.equal(formatRelativeTime('2026-01-10T09:00:00.000Z', now), '۳ ساعت پیش');
  assert.equal(formatRelativeTime('2026-01-07T12:00:00.000Z', now), '۳ روز پیش');
  assert.equal(formatRelativeTime('not-a-date', now), '');
});
