import { categoryLabel } from './categories.js';
import { formatJalaliDate } from '../../utils/format.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function textLines(value) {
  return escapeHtml(value).replace(/\r?\n/g, '<br />');
}

function cssString(value) {
  return String(value ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
}

function isImageAttachment(item) {
  return item.kind === 'image' || (typeof item.mimeType === 'string' && item.mimeType.startsWith('image/'));
}

function formatJalaliTime(date) {
  try {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      timeZone: 'Asia/Tehran',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    try {
      return date.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', hour12: false });
    } catch {
      return '—';
    }
  }
}

function renderAttachment(item, index) {
  const caption = typeof item.caption === 'string' ? item.caption.trim() : '';
  const name = item.name || `پیوست ${index + 1}`;
  const media = isImageAttachment(item)
    ? `<img class="attachment-image" src="${escapeHtml(item.url)}" alt="${escapeHtml(name)}" />`
    : `<a class="attachment-file" href="${escapeHtml(item.url)}" download><span class="file-tag">فایل</span><span>${escapeHtml(name)}</span></a>`;
  return `<figure class="attachment">
    ${media}
    ${caption ? `<figcaption class="attachment-caption">${textLines(caption)}</figcaption>` : ''}
  </figure>`;
}

function renderEntry(entry, index) {
  const attachments = Array.isArray(entry.attachments) ? entry.attachments : [];
  const imageCount = attachments.filter(isImageAttachment).length;
  const fileCount = attachments.length - imageCount;
  const infoBits = [];
  if (imageCount) infoBits.push(`${imageCount} تصویر`);
  if (fileCount) infoBits.push(`${fileCount} فایل`);

  const body = typeof entry.body === 'string' ? entry.body.trim() : '';
  return `<article class="note">
    <header class="note-head">
      <span class="note-index">یادداشت ${index + 1}</span>
      <span class="note-category">${escapeHtml(categoryLabel(entry.category))}</span>
      <h2>${escapeHtml(entry.title || 'بدون عنوان')}</h2>
      <div class="note-meta">
        <span>تاریخ ثبت: ${escapeHtml(formatJalaliDate(entry.createdAt || entry.updatedAt))}</span>
        <span>آخرین ویرایش: ${escapeHtml(formatJalaliDate(entry.updatedAt))}</span>
        ${infoBits.length ? `<span>پیوست‌ها: ${infoBits.join(' · ')}</span>` : ''}
      </div>
    </header>
    ${body ? `<div class="note-body">${textLines(entry.body)}</div>` : ''}
    ${attachments.length ? `<div class="attachments">${attachments.map(renderAttachment).join('')}</div>` : ''}
  </article>`;
}

/**
 * Builds a printable A4 document for one or more notebook entries.
 * Pure (no DOM access) so it can be unit-tested.
 */
export function buildNotebookHtml({ entries = [], generatedAt = new Date(), title = 'دفترچه فنی' } = {}) {
  const safeEntries = Array.isArray(entries) ? entries : [];
  const generated = generatedAt instanceof Date ? generatedAt : new Date(generatedAt);
  const generatedLabel = formatJalaliDate(generated);
  const generatedTime = formatJalaliTime(generated);
  const multi = safeEntries.length > 1;
  const body = safeEntries.length
    ? safeEntries.map(renderEntry).join('\n')
    : '<p class="empty">یادداشتی برای خروجی انتخاب نشده است.</p>';

  const headerTitle = multi ? title : (safeEntries[0]?.title ? `${title} — ${safeEntries[0].title}` : title);
  const headerRight = cssString('هندبوک توزیع');
  const headerLeft = cssString(`تاریخ: ${generatedLabel}   ساعت: ${generatedTime}`);

  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(headerTitle)}</title>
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
      background: #F7F4EC;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .watermark {
      position: fixed;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%) rotate(-30deg);
      font-size: 72px;
      font-weight: 900;
      color: #0B2F63;
      opacity: 0.06;
      z-index: 0;
      pointer-events: none;
      white-space: nowrap;
    }
    .content {
      position: relative;
      z-index: 1;
    }
    .title-block {
      text-align: center;
      margin: 0 0 14px;
      padding: 12px 16px;
      border: 1px solid #C9DAEA;
      border-radius: 12px;
      background: #FFFFFF;
      box-shadow: 0 2px 8px rgba(11, 47, 99, 0.06);
    }
    .title-block h1 {
      margin: 0;
      font-size: 20px;
      font-weight: 900;
      color: #0B2F63;
      text-align: center;
    }
    .note {
      border: 1px solid #C9DAEA;
      border-radius: 12px;
      padding: 12px 14px;
      margin-bottom: 12px;
      background: #FFFFFF;
      box-shadow: 0 2px 8px rgba(11, 47, 99, 0.04);
      break-inside: avoid;
      page-break-inside: avoid;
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
    .note-head h2 { margin: 4px 0; font-size: 16px; color: #0B2F63; text-align: right; }
    .note-meta { display: flex; flex-wrap: wrap; gap: 12px; font-size: 9.5px; color: #5b7a94; }
    .note-body {
      min-height: 0;
      height: auto;
      white-space: normal;
      word-break: break-word;
      font-size: 11.5px;
      padding: 8px 10px;
      border: 1px solid #E4EEF7;
      border-radius: 8px;
      background: #FAFCFE;
      margin-top: 8px;
    }
    .attachments { margin-top: 10px; display: block; }
    .attachment {
      margin: 10px 0 14px;
      padding: 8px;
      border: 1px solid #DCE5EF;
      border-radius: 10px;
      background: #F8FAFC;
      break-inside: avoid;
      page-break-inside: avoid;
      text-align: center;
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
      text-decoration: none;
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
      padding: 6px 8px;
      border-top: 1px dashed #C9DAEA;
      font-size: 11px;
      color: #274A68;
      line-height: 1.9;
      text-align: center;
    }
    .empty { color: #5b7a94; text-align: center; padding: 30px 0; }
  </style>
</head>
<body>
  <div class="watermark">هندبوک توزیع</div>
  <div class="content">
    <section class="title-block">
      <h1>${escapeHtml(title)}</h1>
    </section>

    ${body}
  </div>
</body>
</html>`;
}

/** Prints a notebook HTML document once its images have loaded, so images are never missing in the PDF. */
export function printNotebookHtml(html, title = 'دفترچه فنی') {
  if (typeof document === 'undefined') throw new Error('چاپ در این محیط در دسترس نیست.');

  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.title = title;
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
    document.body.appendChild(frame);
    const remove = () => frame.parentNode?.removeChild(frame);
    const frameWindow = frame.contentWindow;
    const frameDocument = frameWindow?.document;
    if (!frameWindow || !frameDocument) {
      remove();
      reject(new Error('مرورگر اجازهٔ ساخت پنجرهٔ چاپ را نداد.'));
      return;
    }

    let printed = false;
    const finishPrint = () => {
      if (printed) return;
      printed = true;
      try {
        frameWindow.focus();
        frameWindow.print();
        resolve();
      } catch (error) {
        reject(error);
      }
      frameWindow.addEventListener('afterprint', remove, { once: true });
      setTimeout(remove, 60000);
    };

    const waitForImages = async () => {
      const images = Array.from(frameDocument.images || []);
      await Promise.all(images.map((image) => {
        if (image.complete) return Promise.resolve();
        return new Promise((done) => {
          image.addEventListener('load', done, { once: true });
          image.addEventListener('error', done, { once: true });
          setTimeout(done, 6000);
        });
      }));
      // Give the layout one frame to settle before printing.
      setTimeout(finishPrint, 50);
    };

    frame.addEventListener('load', () => { waitForImages().catch(finishPrint); }, { once: true });
    frameDocument.open();
    frameDocument.write(html);
    frameDocument.close();
    // Fallback if the iframe load event does not fire in the current browser.
    setTimeout(() => { if (!printed) waitForImages().catch(finishPrint); }, 1200);
  });
}
