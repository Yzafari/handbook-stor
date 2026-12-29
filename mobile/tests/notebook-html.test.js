import test from 'node:test';
import assert from 'node:assert/strict';
import { buildNotebookHtml } from '../src/features/notebook/notebookHtml.ts';

const ENTRY = {
  title: 'بازرسی <پایه> برق',
  body: 'خط اول متن فارسی\nLine 2: 20 kV feeder',
  category: 'FIELD_EXPERIENCE',
  createdAt: '2026-01-02T10:00:00.000Z',
  updatedAt: '2026-01-03T10:00:00.000Z',
  attachments: [
    { id: 'a1', kind: 'image', src: 'data:image/jpeg;base64,AAAA', name: 'پایه.jpg', caption: 'پایه بتنی ۱۲ متری، دارای ترک در قسمت فوقانی و نیازمند بررسی وضعیت مکانیکی.' },
    { id: 'a2', kind: 'file', name: 'گزارش.pdf', caption: 'مستند تکمیلی' },
  ],
};

test('notebook PDF html is RTL, A4, escapes text and keeps each caption under its image', () => {
  const html = buildNotebookHtml({ entries: [ENTRY], generatedAt: '2026-02-01T10:00:00.000Z', title: 'دفترچه فنی' });

  assert.ok(html.includes('dir="rtl"'));
  assert.ok(html.includes('@page'));
  assert.ok(html.includes('size: A4'));
  assert.ok(html.includes('تاریخ ثبت'));
  assert.ok(html.includes('آخرین ویرایش'));
  assert.ok(html.includes('تجربیات اجرایی'));
  assert.ok(html.includes('&lt;پایه&gt;'));
  assert.ok(!html.includes('<پایه>'));
  assert.ok(html.includes('Line 2: 20 kV feeder'));
  assert.ok(html.includes('data:image/jpeg;base64,AAAA'));
  assert.ok(html.includes('گزارش.pdf'));

  const figureStart = html.indexOf('<figure class="attachment">');
  const imageIndex = html.indexOf('data:image/jpeg;base64,AAAA');
  const captionIndex = html.indexOf('پایه بتنی ۱۲ متری');
  const secondFigure = html.indexOf('<figure class="attachment">', figureStart + 1);
  assert.ok(imageIndex > figureStart);
  assert.ok(captionIndex > imageIndex);
  assert.ok(secondFigure > captionIndex);
  assert.ok(html.includes('break-inside: avoid'));
  assert.ok(html.includes('break-inside: auto'));
  assert.ok(!html.includes('page-break-before: always'));
});

test('notebook PDF html keeps order for multiple entries and marks missing images', () => {
  const second = { ...ENTRY, title: 'یادداشت دوم', attachments: [{ id: 'a3', kind: 'image', unavailable: true, name: 'gone.jpg' }] };
  const html = buildNotebookHtml({ entries: [ENTRY, second], title: 'دفترچه فنی' });
  assert.ok(html.includes('یادداشت 1'));
  assert.ok(html.includes('یادداشت 2'));
  assert.ok(html.indexOf(ENTRY.title) < html.indexOf(second.title));
  assert.ok(html.includes('تصویر در دسترس نبود'));
});

test('notebook PDF html stays valid with no entries', () => {
  const html = buildNotebookHtml({ entries: [], title: 'دفترچه فنی' });
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(html.includes('یادداشتی برای خروجی انتخاب نشده است.'));
});
