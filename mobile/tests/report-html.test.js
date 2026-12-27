import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReportHtml } from '../src/features/technical-tools/utils/reportHtml.ts';

const PAYLOAD = {
  title: 'بررسی مکانیکی <پایه>',
  subtitle: 'فشار ضعیف',
  sections: [
    {
      title: 'نتایج',
      note: 'کشش مبنا ۲۰٪',
      rows: [
        { label: 'کشش هادی', value: '415 daN', status: 'ok' },
        { label: 'فلش', value: '0.47 m', status: 'warn' },
      ],
    },
  ],
  notes: ['تأیید مهندس طراح لازم است.'],
};

test('report html is RTL, branded and includes the A4 page rule', () => {
  const html = buildReportHtml(PAYLOAD, 'data:image/jpeg;base64,AAAA');

  assert.ok(html.includes('dir="rtl"'));
  assert.ok(html.includes('هندبوک توزیع'));
  assert.ok(html.includes('@page { size: A4'));
  assert.ok(html.includes('415 daN'));
  assert.ok(html.includes('0.47 m'));
  assert.ok(html.includes('data:image/jpeg;base64,AAAA'));
  assert.ok(html.includes('class="badge ok"'));
  assert.ok(html.includes('class="badge warn"'));
  assert.ok(html.includes('کشش مبنا ۲۰٪'));
  assert.ok(html.includes('تأیید مهندس طراح لازم است.'));
});

test('user text is escaped and no background means no image block', () => {
  const html = buildReportHtml(PAYLOAD, null);

  assert.ok(html.includes('&lt;پایه&gt;'));
  assert.ok(!html.includes('<پایه>'));
  assert.ok(!html.includes('class="page-bg"'));
  assert.ok(!html.includes('data:image/jpeg'));
});

test('empty sections still produce a valid document', () => {
  const html = buildReportHtml({ title: 'گزارش', sections: [] }, null);

  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(html.includes('گزارش'));
  assert.ok(!html.includes('<section class="card notes">'));
});

test('tables keep all columns and images are embedded', () => {
  const html = buildReportHtml(
    {
      title: 'جدول',
      sections: [],
      tables: [{ title: 'مقادیر', columns: ['نام', 'مقدار'], rows: [['الف', '1'], ['ب', '2']] }],
      images: [{ dataUri: 'data:image/png;base64,AAAA', caption: 'تصویر مرجع' }],
    },
    null
  );

  assert.ok(html.includes('<table class="data">'));
  assert.ok(html.includes('<th>نام</th>'));
  assert.ok(html.includes('<td><bdi dir="ltr">ب</bdi></td>'));
  assert.ok(html.includes('data:image/png;base64,AAAA'));
  assert.ok(html.includes('تصویر مرجع'));
  assert.ok(html.includes('page-break-inside: auto'));
});
