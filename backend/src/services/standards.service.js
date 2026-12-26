import { AppError } from '../utils/response.util.js';
import { env } from '../config/env.js';
import { createDownloadUrl, isS3Configured, listStandardObjects } from './s3.service.js';

const PREFIX = 'standards/';

function baseName(key) {
  return key.split('/').pop() || key;
}

function versionOfObject(object) {
  const etag = typeof object.ETag === 'string' ? object.ETag.replace(/"/g, '') : '';
  if (etag) return etag;
  const updatedAt = object.LastModified ? object.LastModified.toISOString() : '';
  return `${Number(object.Size ?? 0)}-${updatedAt}`;
}

async function toPublicStandard(object) {
  const key = object.Key;
  const size = Number(object.Size ?? 0);
  const updatedAt = object.LastModified ? object.LastModified.toISOString() : null;
  const version = versionOfObject(object);
  return {
    id: key,
    key,
    fileId: key,
    fileName: baseName(key),
    size,
    fileSize: size,
    lastModified: updatedAt,
    updatedAt,
    version,
    contentHash: version,
    etag: typeof object.ETag === 'string' ? object.ETag : null,
    contentType: 'application/pdf',
    downloadUrl: await createDownloadUrl(key),
    available: true,
  };
}

/** فهرست فایل‌های باکت به همراه لینک امضاشدهٔ یک‌ساعته. */
export async function listStandards() {
  if (!isS3Configured()) {
    throw new AppError(500, 'S3_NOT_CONFIGURED', 'اتصال به فضای ذخیره‌سازی روی سرور تنظیم نشده است');
  }

  let objects;
  try {
    objects = await listStandardObjects(PREFIX);
  } catch (error) {
    console.error('[standards] S3 list failed:', error?.name, error?.message);
    throw new AppError(500, 'S3_LIST_FAILED', 'دریافت فهرست فایل‌ها از فضای ذخیره‌سازی ناموفق بود');
  }

  const items = await Promise.all(objects.map(toPublicStandard));
  items.sort((a, b) => a.fileName.localeCompare(b.fileName));

  return {
    items,
    storageConfigured: true,
    expiresIn: env.S3_PRESIGN_EXPIRES_SECONDS,
  };
}

/** یک فایل با کلید مشخص. کلید مسیر کامل داخل باکت است. */
export async function findStandardByKey(key) {
  const decoded = decodeURIComponent(String(key || '')).replace(/^\/+/, '');
  if (!decoded.startsWith(PREFIX) || !decoded.toLowerCase().endsWith('.pdf')) return null;
  if (!isS3Configured()) {
    throw new AppError(500, 'S3_NOT_CONFIGURED', 'اتصال به فضای ذخیره‌سازی روی سرور تنظیم نشده است');
  }
  return {
    id: decoded,
    key: decoded,
    fileId: decoded,
    fileName: baseName(decoded),
    contentType: 'application/pdf',
    downloadUrl: await createDownloadUrl(decoded),
    available: true,
  };
}