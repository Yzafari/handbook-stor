/**
 * Printable A4 HTML for the technical notebook (single or multiple notes).
 * Pure module (no react-native imports) so node --test can verify it.
 */
import { categoryTitle } from './notebookLabels.ts';

export type NotebookPdfAttachment = {
  id: string;
  kind: 'image' | 'file';
  /** Resolved URL or data URI for images, display name fallback for files. */
  src?: string;
  name?: string;
  caption?: string;
  /** Set when an image could not be loaded, so the PDF states this instead of failing silently. */
  unavailable?: boolean;
};

export type NotebookPdfEntry = {
  title: string;
  body: string;
  category?: string;
  createdAt?: string;
  updatedAt?: string;
  attachments?: NotebookPdfAttachment[];
};

export type NotebookPdfPayload = {
  entries: NotebookPdfEntry[];
  generatedAt?: string | Date;
  title?: string;
};

function cssString(value: string): string {
  return String(value ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
}

export function escapeNotebookHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function textLines(value: string): string {
  return escapeNotebookHtml(value).replace(/\r?\n/g, '<br />');
}

function faDate(value: string | Date | undefined): string {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return date.toLocaleDateString('fa-IR-u-ca-persian', { timeZone: 'Asia/Tehran', year: 'numeric', month: 'long', day: 'numeric' });
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function renderAttachment(item: NotebookPdfAttachment, index: number): string {
  const caption = typeof item.caption === 'string' ? item.caption.trim() : '';
  const name = item.name || `پیوست ${index + 1}`;
  let media: string;
  if (item.kind === 'image' && item.src && !item.unavailable) {
    media = `<img class="attachment-image" src="${escapeNotebookHtml(item.src)}" alt="${escapeNotebookHtml(name)}" />`;
  } else if (item.kind === 'image' && item.unavailable) {
    media = `<div class="attachment-file"><span class="file-tag">تصویر</span><span>${escapeNotebookHtml(name)} — تصویر در دسترس نبود</span></div>`;
  } else {
    media = `<div class="attachment-file"><span class="file-tag">فایل</span><span>${escapeNotebookHtml(name)}</span></div>`;
  }
  return `<figure class="attachment">
      ${media}
      ${caption ? `<figcaption class="attachment-caption">${textLines(caption)}</figcaption>` : ''}
    </figure>`;
}

function renderEntry(entry: NotebookPdfEntry, index: number): string {
  const attachments = Array.isArray(entry.attachments) ? entry.attachments : [];
  const imageCount = attachments.filter((item) => item.kind === 'image').length;
  const fileCount = attachments.length - imageCount;
  const info: string[] = [];
  if (imageCount) info.push(`${imageCount} تصویر`);
  if (fileCount) info.push(`${fileCount} فایل`);

  return `<article class="note">
    <header class="note-head">
      <span class="note-index">یادداشت ${index + 1}</span>
      <span class="note-category">${escapeNotebookHtml(categoryTitle(entry.category, 'fa'))}</span>
      <h2>${escapeNotebookHtml(entry.title || 'بدون عنوان')}</h2>
      <div class="note-meta">
        <span>تاریخ ثبت: ${escapeNotebookHtml(faDate(entry.createdAt || entry.updatedAt))}</span>
        <span>آخرین ویرایش: ${escapeNotebookHtml(faDate(entry.updatedAt))}</span>
        ${info.length ? `<span>پیوست‌ها: ${info.join(' · ')}</span>` : ''}
      </div>
    </header>
    <div class="note-body">${textLines(entry.body || '')}</div>
    ${attachments.length ? `<div class="attachments">${attachments.map(renderAttachment).join('')}</div>` : ''}
  </article>`;
}

export function buildNotebookHtml(payload: NotebookPdfPayload): string {
  const entries = Array.isArray(payload.entries) ? payload.entries : [];
  const title = payload.title || 'دفترچه فنی';
  const generated = payload.generatedAt ? new Date(payload.generatedAt) : new Date();
  const generatedLabel = faDate(generated);
  const multi = entries.length > 1;
  const body = entries.length
    ? entries.map(renderEntry).join('\n')
    : '<p class="empty">یادداشتی برای خروجی انتخاب نشده است.</p>';
  const headerRight = cssString(`هندبوک توزیع · ${title}`);
  const headerLeft = cssString(`تاریخ تهیه گزارش: ${generatedLabel}`);
  const footerRight = cssString('سند تولیدشده از دفترچه فنی هندبوک توزیع');
  const footerLeft = cssString(`تاریخ تهیه: ${generatedLabel}`);

  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeNotebookHtml(title)}</title>
  <style>
    @page {
      size: A4;
      margin: 24mm 14mm 20mm;
      @top-right {
        content: "${headerRight}";
        font-family: Vazirmatn, Tahoma, "Noto Naskh Arabic", Arial, sans-serif;
        font-size: 10px;
        font-weight: 700;
        color: #0B2F63;
        direction: rtl;
        vertical-align: bottom;
        padding-bottom: 2mm;
      }
      @top-left {
        content: "${headerLeft}";
        font-family: Vazirmatn, Tahoma, "Noto Naskh Arabic", Arial, sans-serif;
        font-size: 9px;
        color: #5b7a94;
        direction: rtl;
        vertical-align: bottom;
        padding-bottom: 2mm;
      }
      @bottom-center {
        content: "صفحه " counter(page) " از " counter(pages);
        font-family: Vazirmatn, Tahoma, "Noto Naskh Arabic", Arial, sans-serif;
        font-size: 9px;
        color: #5b7a94;
        vertical-align: top;
        padding-top: 2mm;
      }
      @bottom-right {
        content: "${footerRight}";
        font-family: Vazirmatn, Tahoma, "Noto Naskh Arabic", Arial, sans-serif;
        font-size: 9px;
        color: #5b7a94;
        direction: rtl;
        vertical-align: top;
        padding-top: 2mm;
      }
      @bottom-left {
        content: "${footerLeft}";
        font-family: Vazirmatn, Tahoma, "Noto Naskh Arabic", Arial, sans-serif;
        font-size: 9px;
        color: #5b7a94;
        direction: rtl;
        vertical-align: top;
        padding-top: 2mm;
      }
    }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; }
    body {
      direction: rtl;
      text-align: right;
      font-family: Vazirmatn, Tahoma, "Noto Naskh Arabic", Arial, sans-serif;
      color: #0A1B2E;
      font-size: 12px;
      line-height: 1.95;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .cover {
      background: #06152B;
      color: #ffffff;
      border-radius: 12px;
      padding: 14px 16px;
      margin-bottom: 12px;
      border-right: 5px solid #00D2C4;
    }
    .cover .brand { font-size: 10px; letter-spacing: 1px; color: #8FE9E1; }
    .cover h1 { margin: 4px 0 2px; font-size: 19px; color: #ffffff; }
    .cover p { margin: 0; font-size: 10.5px; color: #C9DAEA; }
    .note {
      border: 1px solid #C9DAEA;
      border-radius: 12px;
      padding: 12px 14px;
      margin-bottom: 12px;
    }
    .note + .note { break-before: page; page-break-before: always; }
    .note-head { border-bottom: 2px solid #E4EEF7; padding-bottom: 8px; margin-bottom: 10px; }
    .note-index { font-size: 9.5px; color: #5b7a94; }
    .note-category {
      float: left;
      background: #E6F7F5;
      color: #0B6B63;
      border-radius: 8px;
      padding: 1px 8px;
      font-size: 9.5px;
      font-weight: 700;
    }
    .note-head h2 { margin: 4px 0; font-size: 16px; color: #0B2F63; }
    .note-meta { display: flex; flex-wrap: wrap; gap: 12px; font-size: 9.5px; color: #5b7a94; }
    .note-body { white-space: normal; word-break: break-word; font-size: 11.5px; }
    .attachments { margin-top: 10px; display: block; }
    .attachment {
      margin: 10px 0 14px;
      padding: 8px;
      border: 1px solid #DCE5EF;
      border-radius: 10px;
      background: #F8FAFC;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .attachment-image {
      display: block;
      max-width: 100%;
      max-height: 185mm;
      width: auto;
      height: auto;
      margin: 0 auto;
      object-fit: contain;
      border-radius: 6px;
    }
    .attachment-file {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 11px;
      color: #0A1B2E;
      padding: 4px 2px;
    }
    .file-tag {
      background: #0B2F63;
      color: #ffffff;
      border-radius: 6px;
      padding: 1px 6px;
      font-size: 9px;
    }
    .attachment-caption {
      margin-top: 6px;
      padding-top: 6px;
      border-top: 1px dashed #C9DAEA;
      font-size: 11px;
      color: #274A68;
      line-height: 1.9;
    }
    .empty { color: #5b7a94; text-align: center; padding: 30px 0; }
  </style>
</head>
<body>
  <section class="cover">
    <div class="brand">هندبوک توزیع · دفترچه فنی مهندسی</div>
    <h1>${escapeNotebookHtml(title)}</h1>
    <p>${multi ? `${entries.length} یادداشت` : 'خروجی یک یادداشت'} · تاریخ تهیه گزارش: ${escapeNotebookHtml(generatedLabel)}</p>
  </section>

  ${body}
</body>
</html>`;
}
