import test from 'node:test';
import assert from 'node:assert/strict';
import { SAFETY_CHECKLIST, SAFETY_RULES, SAFETY_TITLES } from '../src/features/safety/safetyContent.ts';
import { buildSafetyPrintHtml } from '../src/features/safety/safetyPrintHtml.ts';

const payload = {
  recordNo: '۱۴۰۴/۱۲/۰۰۰۱',
  description: 'تعویض مقره روی پایه فشار متوسط',
  advice: { topic: 'height', topicLabel: 'کار در ارتفاع و روی پایه', title: 'کمربند و طناب نجات', text: 'پیش از صعود کمربند را ببندید.' },
  rules: SAFETY_RULES,
  checklist: SAFETY_CHECKLIST.map((label, index) => ({ label, done: index === 0 })),
  printedAt: '2026-01-10T12:00:00.000Z',
};

const html = buildSafetyPrintHtml(payload);

test('the sheet is a Persian RTL print document', () => {
  assert.match(html, /<html lang="fa" dir="rtl">/);
  assert.match(html, /@page \{ size: A4/);
  assert.match(html, /@media print/);
  assert.ok(html.includes(SAFETY_TITLES.screen));
});

test('the sheet contains exactly the tab content', () => {
  assert.ok(html.includes(SAFETY_TITLES.recordNo));
  assert.ok(html.includes(payload.recordNo));
  assert.ok(html.includes(payload.description));
  assert.ok(html.includes(SAFETY_TITLES.rules));
  for (const rule of SAFETY_RULES) assert.ok(html.includes(rule.title), rule.title);
  assert.ok(html.includes(SAFETY_TITLES.advice));
  assert.ok(html.includes(payload.advice.title));
  assert.ok(html.includes(SAFETY_TITLES.checklist));
  for (const label of SAFETY_CHECKLIST) assert.ok(html.includes(label), label);
  assert.ok(html.includes('۱ از ۶ مورد انجام شد'));

  // no buttons, video, comments or colleague messages in the print output
  assert.doesNotMatch(html, /<button|<video|<iframe|<input|دیدگاه|پیام‌های اخیر/);
});

test('the sheet is well-formed', () => {
  for (const tag of ['main', 'section', 'h1', 'h2', 'ol', 'ul', 'li', 'div', 'span', 'p']) {
    const opened = (html.match(new RegExp(`<${tag}[ >]`, 'g')) || []).length;
    const closed = (html.match(new RegExp(`</${tag}>`, 'g')) || []).length;
    assert.equal(opened, closed, `${tag} tags must be balanced`);
  }
});

test('user text is escaped', () => {
  const unsafe = buildSafetyPrintHtml({
    ...payload,
    recordNo: '<script>alert("x")</script>',
    description: 'برش & جوشکاری',
  });

  assert.doesNotMatch(unsafe, /<script>alert/);
  assert.ok(unsafe.includes('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;'));
  assert.ok(unsafe.includes('برش &amp; جوشکاری'));
});

test('missing values fall back to a placeholder', () => {
  const empty = buildSafetyPrintHtml({ ...payload, recordNo: '  ', description: '', advice: null });
  assert.ok(empty.includes('ثبت نشده'));
  assert.ok(empty.includes('شرح عملیات وارد نشده است'));
});
