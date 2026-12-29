import { describe, expect, it } from 'vitest';
import { buildNotebookHtml } from './notebookPdf.js';

const ENTRY = {
  entityId: 'e1',
  title: 'بازرسی <پایه> برق',
  body: 'خط اول متن فارسی\nLine 2: 20 kV feeder',
  category: 'FIELD_EXPERIENCE',
  createdAt: '2026-01-02T10:00:00.000Z',
  updatedAt: '2026-01-03T10:00:00.000Z',
  attachments: [
    { id: 'a1', kind: 'image', url: '/uploads/notebook/pole.jpg', name: 'پایه.jpg', caption: 'پایه بتنی ۱۲ متری، دارای ترک در قسمت فوقانی و نیازمند بررسی وضعیت مکانیکی.' },
    { id: 'a2', kind: 'file', url: '/uploads/notebook/report.pdf', name: 'گزارش.pdf', caption: 'مستند تکمیلی' },
  ],
};

describe('notebook PDF html', () => {
  it('builds an RTL A4 document with Persian metadata, body and attachments in order', () => {
    const html = buildNotebookHtml({ entries: [ENTRY], generatedAt: new Date('2026-02-01T10:00:00.000Z'), title: 'دفترچه فنی' });

    expect(html).toContain('dir="rtl"');
    expect(html).toContain('@page');
    expect(html).toContain('size: A4');
    expect(html).toContain('تاریخ ثبت');
    expect(html).toContain('آخرین ویرایش');
    expect(html).toContain('تجربیات اجرایی');
    expect(html).toContain('&lt;پایه&gt;');
    expect(html).not.toContain('<پایه>');
    expect(html).toContain('Line 2: 20 kV feeder');
    expect(html).toContain('/uploads/notebook/pole.jpg');
    expect(html).toContain('پایه بتنی ۱۲ متری، دارای ترک در قسمت فوقانی و نیازمند بررسی وضعیت مکانیکی.');
    expect(html).toContain('/uploads/notebook/report.pdf');
    expect(html).toContain('گزارش.pdf');
    // Image figure contains its caption directly under it, and never splits across pages.
    const figureStart = html.indexOf('<figure class="attachment">');
    const imageIndex = html.indexOf('/uploads/notebook/pole.jpg');
    const captionIndex = html.indexOf('پایه بتنی ۱۲ متری');
    const secondFigure = html.indexOf('<figure class="attachment">', figureStart + 1);
    expect(imageIndex).toBeGreaterThan(figureStart);
    expect(captionIndex).toBeGreaterThan(imageIndex);
    expect(secondFigure).toBeGreaterThan(captionIndex);
    expect(html).toContain('break-inside: avoid');
    expect(html).toContain('break-inside: auto');
    expect(html).not.toContain('page-break-before: always');
  });

  it('renders multiple entries with independent headers', () => {
    const second = { ...ENTRY, entityId: 'e2', title: 'یادداشت دوم', attachments: [] };
    const html = buildNotebookHtml({ entries: [ENTRY, second], title: 'دفترچه فنی' });
    expect(html).toContain('یادداشت 1');
    expect(html).toContain('یادداشت 2');
    expect(html.indexOf(ENTRY.title)).toBeLessThan(html.indexOf(second.title));
  });

  it('keeps heading and metadata for an empty list valid', () => {
    const html = buildNotebookHtml({ entries: [], title: 'دفترچه فنی' });
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain('یادداشتی برای خروجی انتخاب نشده است.');
  });
});
