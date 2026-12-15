import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import type { StandardFile } from '../../../core/network/standards';

const CACHE_DIR = 'handbook-standards/';
const MISSING_LINK = 'لینک دانلود این فایل هنوز روی سرور تنظیم نشده است';

function cacheDirectory(): string {
  const base = FileSystem.cacheDirectory ?? FileSystem.documentDirectory;
  if (!base) throw new Error('فضای ذخیره‌سازی فایل در این دستگاه در دسترس نیست');
  return `${base}${CACHE_DIR}`;
}

/** فایل PDF را دانلود می‌کند و مسیر محلی آن را برمی‌گرداند. */
export async function downloadStandardPdf(item: StandardFile): Promise<string> {
  if (!item.downloadUrl) throw new Error(MISSING_LINK);

  const directory = cacheDirectory();
  await FileSystem.makeDirectoryAsync(directory, { intermediates: true }).catch(() => {});

  const safeName = item.key.replace(/[^A-Za-z0-9._-]/g, '_');
  const target = `${directory}${safeName}`;
  const info = await FileSystem.getInfoAsync(target).catch(() => ({ exists: false } as any));
  if (info.exists) return target;

  // ابتدا در فایل موقت دانلود می‌شود تا دانلود نیمه‌کاره به‌عنوان PDF سالم ذخیره نشود.
  const temporary = `${target}.part`;
  await FileSystem.deleteAsync(temporary, { idempotent: true }).catch(() => {});
  try {
    await FileSystem.downloadAsync(item.downloadUrl, temporary);
    await FileSystem.moveAsync({ from: temporary, to: target });
  } catch (error) {
    await FileSystem.deleteAsync(temporary, { idempotent: true }).catch(() => {});
    throw error;
  }

  return target;
}

/** در وب لینک امضاشده را در تب جدید باز می‌کند و در صورت بسته شدن پاپ‌آپ با تگ a کلیک می‌کند. */
function openOnWeb(url: string): void {
  if (typeof window === 'undefined') throw new Error('باز کردن فایل در مرورگر ممکن نیست');

  // بدون noopener در پارامترها تا اگر پاپ‌آپ بسته شد مقدار null برگردد؛ در عوض opener صفر می‌شود.
  const popup = window.open(url, '_blank');
  if (popup) {
    try {
      popup.opener = null;
    } catch {
      // برخی مرورگرها اجازهٔ تغییر opener را نمی‌دهند.
    }
    return;
  }

  const doc = window.document;
  if (doc?.body) {
    const anchor = doc.createElement('a');
    anchor.href = url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.style.display = 'none';
    doc.body.appendChild(anchor);
    anchor.click();
    doc.body.removeChild(anchor);
    return;
  }

  if (window.location?.assign) {
    window.location.assign(url);
    return;
  }

  throw new Error('باز کردن فایل در مرورگر ممکن نیست');
}

/** PDF استاندارد را دانلود و با برگهٔ اشتراک‌گذاری سیستم باز می‌کند. */
export async function openStandardPdf(item: StandardFile): Promise<void> {
  if (!item.downloadUrl) throw new Error(MISSING_LINK);

  if (Platform.OS === 'web') {
    openOnWeb(item.downloadUrl);
    return;
  }

  const uri = await downloadStandardPdf(item);

  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('باز کردن فایل در این دستگاه ممکن نیست؛ فایل روی گوشی ذخیره شد');
  }

  await Sharing.shareAsync(uri, {
    mimeType: 'application/pdf',
    UTI: 'com.adobe.pdf',
    dialogTitle: item.fileName,
  });
}
