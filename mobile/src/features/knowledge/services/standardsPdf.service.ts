import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Linking from 'expo-linking';
import * as Sharing from 'expo-sharing';
import type { StandardFile } from '../../../core/network/standards';
import {
  downloadPdf,
  getCachedPdf,
  isOnline,
  NEED_INTERNET_MESSAGE,
} from '../../../core/offline/pdfCache';

const MISSING_LINK = 'لینک دانلود این فایل هنوز روی سرور تنظیم نشده است';

export type OpenStandardOptions = {
  onProgress?: (percent: number) => void;
};

export type OpenStandardResult = {
  uri: string;
  offlineUsed: boolean;
  staleError?: string;
};

function standardVersion(item: StandardFile): string {
  return item.version || item.contentHash || item.etag || item.lastModified || `size-${item.size}`;
}

async function shareFile(uri: string, title: string, mimeType: string): Promise<void> {
  // expo-sharing only accepts local file:// URLs. On Android it converts the
  // file to its own FileProvider content:// URI and grants read permission to
  // the target app. Passing a content:// URI here throws "Only local file URLs
  // are supported", so the PDF never opened. Always pass the file:// URI.
  const info = await FileSystem.getInfoAsync(uri).catch(() => null);
  if (!info || !(info as any).exists) {
    throw new Error('فایل روی گوشی ذخیره نشده است؛ دوباره تلاش کنید.');
  }
  const options = {
    mimeType,
    UTI: mimeType === 'application/pdf' ? 'com.adobe.pdf' : undefined,
    dialogTitle: title,
  };
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, options);
    return;
  }
  // Last resort when the share sheet is unavailable: open the app-private
  // content URI with the system viewer.
  try {
    const openUri = Platform.OS === 'android'
      ? await FileSystem.getContentUriAsync(uri)
      : uri;
    if (await Linking.canOpenURL(openUri).catch(() => false)) {
      await Linking.openURL(openUri);
      return;
    }
  } catch {
    // Fall through to the readable error below.
  }
  throw new Error('باز کردن فایل در این دستگاه ممکن نیست؛ فایل روی گوشی ذخیره شد');
}

/** Opens a signed link in a new tab on web (no offline cache there). */
function openOnWeb(url: string): void {
  if (typeof window === 'undefined') throw new Error('باز کردن فایل در مرورگر ممکن نیست');

  const popup = window.open(url, '_blank');
  if (popup) {
    try { popup.opener = null; } catch { /* some browsers block this */ }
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

/**
 * Opens a standard PDF using the app-private offline cache.
 * - Cached and online with the same version: opens from cache, no download.
 * - Cached and offline: opens the cached copy (offlineUsed = true).
 * - Online and server has a newer version: downloads the new copy first, then opens it.
 * - Not cached and offline: throws NEED_INTERNET_MESSAGE.
 */
export async function openStandardPdf(
  item: StandardFile,
  userId: string = 'guest',
  options: OpenStandardOptions = {},
): Promise<OpenStandardResult> {
  if (!item.downloadUrl) throw new Error(MISSING_LINK);

  if (Platform.OS === 'web') {
    openOnWeb(item.downloadUrl);
    return { uri: item.downloadUrl, offlineUsed: false };
  }

  const mimeType = item.contentType || 'application/pdf';
  const version = standardVersion(item);
  const cached = await getCachedPdf(userId, item.key);
  const online = await isOnline();

  if (cached && (!online || cached.version === version)) {
    await shareFile(cached.localUri, item.fileName, mimeType);
    return { uri: cached.localUri, offlineUsed: !online };
  }

  if (!online) throw new Error(NEED_INTERNET_MESSAGE);

  const download = () => downloadPdf({
    userId,
    fileId: item.key,
    version,
    contentHash: item.contentHash || version,
    size: item.size,
    mimeType,
    title: item.fileName,
    url: item.downloadUrl,
    metadata: { key: item.key, fileName: item.fileName, originalName: item.fileName, contentType: mimeType },
    onProgress: options.onProgress,
  });

  if (cached) {
    try {
      const updated = await download();
      await shareFile(updated.localUri, item.fileName, mimeType);
      return { uri: updated.localUri, offlineUsed: false };
    } catch (error: any) {
      // Keep the old cached copy intact if the new download fails.
      const stillCached = await getCachedPdf(userId, item.key);
      if (stillCached) {
        await shareFile(stillCached.localUri, item.fileName, mimeType);
        return { uri: stillCached.localUri, offlineUsed: false, staleError: error?.message || 'دریافت نسخه‌ی جدید ناموفق بود؛ نسخه‌ی ذخیره‌شده نمایش داده می‌شود.' };
      }
      throw error;
    }
  }

  const downloaded = await download();
  options.onProgress?.(100);
  await shareFile(downloaded.localUri, item.fileName, mimeType);
  return { uri: downloaded.localUri, offlineUsed: false };
}

/** Kept for callers that only need the cached file path. */
export async function downloadStandardPdf(item: StandardFile, userId: string = 'guest'): Promise<string> {
  const result = await openStandardPdf(item, userId);
  return result.uri;
}

/** Deletes the local file for a standard (used by screens that bypass the cache module). */
export async function deleteLocalFile(uri: string): Promise<void> {
  await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
}
