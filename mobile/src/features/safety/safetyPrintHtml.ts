/**
 * برگهٔ چاپ/PDF تب «پیام‌ها و اصول ایمنی».
 *
 * فقط محتوای همین تب ساخته می‌شود: شماره رکورد، شرح عملیات، پنج قاعده، پیام ایمنی
 * و چک‌لیست. ویدیو، دیدگاه‌ها، پیام‌های همکاران و دکمه‌ها در این سند وجود ندارند.
 * Pure module (بدون import از react-native) تا با node --test قابل تست باشد.
 */
import { escapeHtml } from '../technical-tools/utils/reportHtml.ts';
import { SAFETY_FOOTNOTE, SAFETY_TITLES, type SafetyRule } from './safetyContent.ts';
import type { SafetyAdvice } from './safetyMessageService.ts';
import { toFaDigits } from './safetyText.ts';

export type SafetyPrintPayload = {
  recordNo: string;
  description: string;
  advice: SafetyAdvice | null;
  rules: SafetyRule[];
  checklist: { label: string; done: boolean }[];
  /** زمان چاپ به‌صورت ISO 8601. */
  printedAt: string;
};

const NOT_ENTERED = 'ثبت نشده';

/** متن کاربر را escape می‌کند و خط‌های جدید را به <br> تبدیل می‌کند. */
function toHtmlLines(value: string): string {
  return escapeHtml(value).replace(/\r?\n/g, '<br />');
}

function printDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return toFaDigits(date.toLocaleDateString('fa-IR'));
  } catch {
    return toFaDigits(date.toISOString().slice(0, 10));
  }
}

export function buildSafetyPrintHtml(payload: SafetyPrintPayload): string {
  const recordNo = payload.recordNo.trim() || NOT_ENTERED;
  const description = payload.description.trim() || NOT_ENTERED;
  const doneCount = payload.checklist.filter((item) => item.done).length;

  const rules = payload.rules
    .map((rule) => `<li><span class="strong">${escapeHtml(rule.title)}:</span> ${escapeHtml(rule.text)}</li>`)
    .join('\n');

  const advice = payload.advice
    ? `<div class="advice">
      <span class="badge">${escapeHtml(payload.advice.topicLabel)}</span>
      <div class="advice-title">${escapeHtml(payload.advice.title)}</div>
      <div>${escapeHtml(payload.advice.text)}</div>
    </div>`
    : '<p class="muted">شرح عملیات وارد نشده است؛ پیامی انتخاب نشد.</p>';

  const checklist = payload.checklist
    .map(
      (item) =>
        `<li><span class="dot${item.done ? ' done' : ''}"></span><span class="check-label">${escapeHtml(item.label)}</span><span class="check-state">${item.done ? 'انجام شد' : 'انجام نشده'}</span></li>`
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${SAFETY_TITLES.screen}</title>
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 16px; direction: rtl; text-align: right; background: #f4f6f8; color: #10202b; font-family: Vazirmatn, Tahoma, 'Noto Naskh Arabic', Arial, sans-serif; line-height: 1.9; }
  .sheet { max-width: 190mm; margin: 0 auto; padding: 20px; background: #ffffff; border: 1px solid #d7dee5; border-radius: 12px; }
  h1 { margin: 0 0 4px; font-size: 20px; }
  h2 { margin: 18px 0 8px; padding-bottom: 4px; font-size: 15px; color: #0b5c3b; border-bottom: 1px solid #e3e9ee; }
  .meta, .muted, .summary { color: #5b6b77; font-size: 12px; }
  .field { display: flex; gap: 8px; margin-bottom: 6px; font-size: 13px; }
  .field .label { min-width: 120px; font-weight: 700; }
  .strong { font-weight: 700; }
  ol { margin: 0; padding: 0 20px 0 0; }
  li { margin-bottom: 6px; font-size: 13px; }
  .advice { padding: 12px; background: #f1fbf6; border: 1px solid #bfe3d2; border-radius: 10px; font-size: 13px; }
  .advice-title { font-weight: 700; margin-bottom: 4px; }
  .badge { display: inline-block; margin-bottom: 6px; padding: 2px 8px; font-size: 11px; font-weight: 700; color: #0b5c3b; background: #dff5ea; border-radius: 8px; }
  .check { margin: 0; padding: 0; list-style: none; }
  .check li { display: flex; align-items: center; gap: 8px; margin: 0; padding: 6px 0; border-bottom: 1px dashed #e3e9ee; }
  .check-label { flex: 1; }
  .check-state { font-size: 11px; color: #5b6b77; }
  .dot { width: 12px; height: 12px; border: 1.5px solid #5b6b77; border-radius: 50%; }
  .dot.done { background: #0b5c3b; border-color: #0b5c3b; }
  .summary { margin-top: 8px; }
  .footnote { margin-top: 18px; padding-top: 8px; font-size: 11px; color: #5b6b77; border-top: 1px solid #e3e9ee; }
  .screen-only { margin: 0 0 12px; font-size: 12px; color: #5b6b77; text-align: center; }
  @media print {
    body { padding: 0; background: #ffffff; }
    .sheet { max-width: none; padding: 0; border: 0; border-radius: 0; }
    .screen-only { display: none !important; }
    h2, .advice, .check li { break-inside: avoid; page-break-inside: avoid; }
  }
</style>
</head>
<body>
<p class="screen-only">در پنجرهٔ چاپ، گزینهٔ «Save as PDF» را برای ذخیرهٔ فایل PDF انتخاب کنید.</p>
<main class="sheet">
  <h1>${SAFETY_TITLES.screen}</h1>
  <div class="meta">هندبوک توزیع · تاریخ چاپ: ${printDate(payload.printedAt)}</div>

  <section>
    <div class="field"><span class="label">${SAFETY_TITLES.recordNo}</span><span>${toHtmlLines(recordNo)}</span></div>
    <div class="field"><span class="label">${SAFETY_TITLES.description}</span><span>${toHtmlLines(description)}</span></div>
  </section>

  <section>
    <h2>${SAFETY_TITLES.rules}</h2>
    <ol>
${rules}
    </ol>
  </section>

  <section>
    <h2>${SAFETY_TITLES.advice}</h2>
    ${advice}
  </section>

  <section>
    <h2>${SAFETY_TITLES.checklist}</h2>
    <ul class="check">
${checklist}
    </ul>
    <div class="summary">${toFaDigits(doneCount)} از ${toFaDigits(payload.checklist.length)} مورد انجام شد</div>
  </section>

  <div class="footnote">${SAFETY_FOOTNOTE}</div>
</main>
</body>
</html>`;
}
