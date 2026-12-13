import { env } from '../config/env.js';
import { STANDARDS_CATALOG } from '../data/standards.catalog.js';

/**
 * پایهٔ عمومی فضای ذخیره‌سازی سکوکلاود. تا وقتی فایل‌ها آپلود نشده‌اند خالی
 * است و پاسخ `downloadUrl: null` می‌گیرد؛ کلاینت همان فهرست را نشان می‌دهد.
 */
function storageBaseUrl() {
  const value = (env.SAKOOCLOUD_STORAGE_BASE_URL || '').trim();
  return value ? value.replace(/\/+$/, '') : '';
}

/** آدرس دانلود یک فایل از مسیر نسبی‌اش در سکوکلاود. */
export function buildStorageUrl(fileName) {
  const base = storageBaseUrl();
  if (!base) return null;
  const path = String(fileName || '')
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  if (!path) return null;
  return `${base}/${path}`;
}

function toPublicStandard(entry) {
  const downloadUrl = buildStorageUrl(entry.fileName);
  return {
    id: entry.id,
    category: entry.category,
    code: entry.code,
    title: entry.title,
    summary: entry.summary,
    fileName: entry.fileName,
    mimeType: 'application/pdf',
    downloadUrl,
    available: Boolean(downloadUrl),
  };
}

export function listStandards() {
  return {
    items: STANDARDS_CATALOG.map(toPublicStandard),
    storageConfigured: Boolean(storageBaseUrl()),
  };
}

export function findStandardById(id) {
  const entry = STANDARDS_CATALOG.find((item) => item.id === id);
  return entry ? toPublicStandard(entry) : null;
}
