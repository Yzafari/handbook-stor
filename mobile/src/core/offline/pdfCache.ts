import * as FileSystem from 'expo-file-system/legacy';
import * as Network from 'expo-network';
import { CryptoDigestAlgorithm, digest } from 'expo-crypto';
import { cacheDocument, getCachedDocument, removeCachedDocument } from './repository';
import { getDatabase } from '../database';
import { assertCacheDownloadAllowed } from './cacheDownloadGate';

export const OFFLINE_NOTICE = 'نسخه‌ی آفلاین نمایش داده می‌شود';
export const NEED_INTERNET_MESSAGE = 'برای مشاهده این فایل نیاز به اینترنت است';
export const DISK_FULL_MESSAGE = 'فضای ذخیره‌سازی کافی نیست؛ برای آزادسازی فضا کش را پاک کنید.';

const CACHE_FOLDER = 'pdf-cache/';
const LEGACY_FOLDERS = ['handbook-standards/', 'handbook-documents/'];

export type CachedPdf = {
  fileId: string;
  version: string | null;
  contentHash: string | null;
  localUri: string;
  size: number;
  downloadedAt: string;
  mimeType: string;
  title: string;
};

export type DownloadPdfInput = {
  userId: string;
  fileId: string;
  version: string;
  contentHash?: string | null;
  size?: number;
  mimeType: string;
  title: string;
  url: string;
  headers?: Record<string, string>;
  expectedSha256?: string | null;
  metadata?: Record<string, unknown>;
  onProgress?: (percent: number) => void;
};

function cacheDirectory(): string {
  const base = FileSystem.documentDirectory;
  if (!base) throw new Error('فضای ذخیره‌سازی فایل در این دستگاه در دسترس نیست');
  return `${base}${CACHE_FOLDER}`;
}

function extensionFor(mimeType: string): string {
  if (mimeType === 'application/pdf') return 'pdf';
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/webp') return 'webp';
  if (mimeType === 'image/jpeg') return 'jpg';
  if (mimeType === 'text/markdown') return 'md';
  if (mimeType === 'text/plain') return 'txt';
  return 'bin';
}

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const hash = await digest(CryptoDigestAlgorithm.SHA256, bytes);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}

async function sha256OfFile(uri: string): Promise<string> {
  const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const hash = await digest(CryptoDigestAlgorithm.SHA256, bytes);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}

// The local name uses only a hash of the fileId plus the version, so Persian
// titles and identical file names can never collide or break the path.
async function localFileName(fileId: string, version: string, mimeType: string): Promise<string> {
  const idPart = (await sha256Hex(fileId)).slice(0, 24);
  const versionPart = String(version || 'v0').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) || 'v0';
  return `${idPart}_${versionPart}.${extensionFor(mimeType)}`;
}

async function isPdfHeaderValid(uri: string): Promise<boolean> {
  try {
    const header = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.UTF8, position: 0, length: 5 });
    return String(header || '').startsWith('%PDF');
  } catch {
    return false;
  }
}

function stripUserPrefix(userId: string, scopedId: string): string {
  const prefix = `${userId}:`;
  return scopedId.startsWith(prefix) ? scopedId.slice(prefix.length) : scopedId;
}

export async function isOnline(): Promise<boolean> {
  const state = await Network.getNetworkStateAsync().catch(() => null);
  return Boolean(state && state.isConnected === true && state.isInternetReachable !== false);
}

export async function getCachedPdf(userId: string, fileId: string): Promise<CachedPdf | null> {
  const row = await getCachedDocument(userId, fileId).catch(() => null);
  if (!row || !row.localUri) return null;
  const info = await FileSystem.getInfoAsync(row.localUri).catch(() => null);
  if (!info || !(info as any).exists) {
    // The metadata exists but the file is gone from disk: drop the stale row.
    await removeCachedDocument(userId, fileId).catch(() => {});
    return null;
  }
  const cachedMimeType = String((row.metadata || {}).mimeType ?? (row.metadata || {}).contentType ?? 'application/pdf');
  if (cachedMimeType === 'application/pdf' && !(await isPdfHeaderValid(row.localUri))) {
    await FileSystem.deleteAsync(row.localUri, { idempotent: true }).catch(() => {});
    await removeCachedDocument(userId, fileId).catch(() => {});
    return null;
  }
  const metadata = (row.metadata || {}) as Record<string, any>;
  return {
    fileId,
    version: row.version,
    contentHash: row.contentHash ?? metadata.contentHash ?? metadata.checksumSha256 ?? null,
    localUri: row.localUri,
    size: row.size || Number(metadata.sizeBytes ?? metadata.fileSize ?? metadata.size ?? 0),
    downloadedAt: String(metadata.downloadedAt ?? row.cachedAt ?? new Date().toISOString()),
    mimeType: String(metadata.mimeType ?? metadata.contentType ?? 'application/pdf'),
    title: String(metadata.title ?? metadata.fileName ?? metadata.originalName ?? fileId),
  };
}

export async function listCachedPdfIds(userId: string): Promise<Set<string>> {
  let db: Awaited<ReturnType<typeof getDatabase>>;
  try {
    db = await getDatabase();
  } catch {
    return new Set<string>();
  }
  const rows = await db.getAllAsync<{ document_id: string; local_uri: string }>(
    'SELECT document_id,local_uri FROM cached_documents WHERE owner_user_id=? AND local_uri IS NOT NULL',
    [userId],
  ).catch(() => []);
  const ids = new Set<string>();
  for (const row of rows) {
    const info = await FileSystem.getInfoAsync(row.local_uri).catch(() => null);
    if (info && (info as any).exists) ids.add(stripUserPrefix(userId, row.document_id));
    else await db.runAsync('DELETE FROM cached_documents WHERE document_id=? AND owner_user_id=?', [row.document_id, userId]).catch(() => {});
  }
  return ids;
}

export async function getPdfCacheSize(userId: string): Promise<number> {
  try {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ total: number | null }>(
      'SELECT SUM(size_bytes) AS total FROM cached_documents WHERE owner_user_id=? AND local_uri IS NOT NULL',
      [userId],
    );
    return Math.max(0, Number(row?.total) || 0);
  } catch {
    return 0;
  }
}

export async function removeCachedPdf(userId: string, fileId: string): Promise<void> {
  const row = await getCachedDocument(userId, fileId).catch(() => null);
  if (row?.localUri) await FileSystem.deleteAsync(row.localUri, { idempotent: true }).catch(() => {});
  await removeCachedDocument(userId, fileId).catch(() => {});
}

/** Deletes every cached file and all cache metadata. Safe to call repeatedly. */
export async function clearPdfCache(): Promise<void> {
  try {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{ local_uri: string | null }>(
      'SELECT local_uri FROM cached_documents WHERE local_uri IS NOT NULL',
    ).catch(() => []);
    for (const row of rows) {
      if (row.local_uri) await FileSystem.deleteAsync(row.local_uri, { idempotent: true }).catch(() => {});
    }
    await db.runAsync('DELETE FROM cached_documents').catch(() => {});
  } catch {
    // The database is unavailable; still remove the cache folders below.
  }
  const bases = [FileSystem.documentDirectory, FileSystem.cacheDirectory].filter(Boolean) as string[];
  for (const base of bases) {
    for (const folder of [CACHE_FOLDER, ...LEGACY_FOLDERS]) {
      await FileSystem.deleteAsync(`${base}${folder}`, { idempotent: true }).catch(() => {});
    }
  }
}

const inFlight = new Map<string, Promise<CachedPdf>>();

/** Downloads one file into app-private storage. Concurrent calls for the samefile share one download. */
export function downloadPdf(input: DownloadPdfInput): Promise<CachedPdf> {
  const key = `${input.userId}::${input.fileId}`;
  const existing = inFlight.get(key);
  if (existing) return existing;
  const task = performDownload(input).finally(() => {
    if (inFlight.get(key) === task) inFlight.delete(key);
  });
  inFlight.set(key, task);
  return task;
}

async function performDownload(input: DownloadPdfInput): Promise<CachedPdf> {
  assertCacheDownloadAllowed();
  const directory = cacheDirectory();
  await FileSystem.makeDirectoryAsync(directory, { intermediates: true }).catch(() => {});

  if (input.size && input.size > 0) {
    const free = await FileSystem.getFreeDiskStorageAsync().catch(() => null);
    if (free != null && Number.isFinite(free) && free < input.size + 2 * 1024 * 1024) {
      throw new Error(DISK_FULL_MESSAGE);
    }
  }

  const safeVersion = String(input.version || 'v0');
  const destination = `${directory}${await localFileName(input.fileId, safeVersion, input.mimeType)}`;
  const temporary = `${destination}.part`;
  await FileSystem.deleteAsync(temporary, { idempotent: true }).catch(() => {});

  const resumable = FileSystem.createDownloadResumable(
    input.url,
    temporary,
    input.headers ? { headers: input.headers } : {},
    event => {
      if (!input.onProgress) return;
      const expected = event.totalBytesExpectedToWrite || input.size || 0;
      if (expected > 0) input.onProgress(Math.min(100, Math.round((event.totalBytesWritten / expected) * 100)));
    },
  );

  let result: Awaited<ReturnType<typeof resumable.downloadAsync>>;
  try {
    result = await resumable.downloadAsync();
  } catch (error) {
    await FileSystem.deleteAsync(temporary, { idempotent: true }).catch(() => {});
    throw error;
  }
  if (!result || result.status < 200 || result.status >= 300) {
    await FileSystem.deleteAsync(temporary, { idempotent: true }).catch(() => {});
    throw new Error(result ? `دانلود فایل ناموفق بود (کد ${result.status})` : 'دانلود فایل ناموفق بود');
  }

  const downloaded = await FileSystem.getInfoAsync(temporary).catch(() => null);
  const actualSize = Number((downloaded as any)?.size ?? 0);
  if (!downloaded || !(downloaded as any).exists || actualSize <= 0) {
    await FileSystem.deleteAsync(temporary, { idempotent: true }).catch(() => {});
    throw new Error('فایل دانلودشده ناقص است؛ دوباره تلاش کنید.');
  }
  if (input.size && input.size > 0 && actualSize !== input.size) {
    await FileSystem.deleteAsync(temporary, { idempotent: true }).catch(() => {});
    throw new Error('حجم فایل دانلودشده با حجم اعلام‌شده مطابقت ندارد.');
  }
  if (input.expectedSha256) {
    let actualSha = '';
    try { actualSha = await sha256OfFile(temporary); }
    catch (error) {
      await FileSystem.deleteAsync(temporary, { idempotent: true }).catch(() => {});
      throw error;
    }
    if (actualSha !== String(input.expectedSha256).toLowerCase()) {
      await FileSystem.deleteAsync(temporary, { idempotent: true }).catch(() => {});
      throw new Error('مجموع کنترلی فایل دانلودشده معتبر نیست.');
    }
  }

  if (input.mimeType === 'application/pdf' && !(await isPdfHeaderValid(temporary))) {
    await FileSystem.deleteAsync(temporary, { idempotent: true }).catch(() => {});
    throw new Error('فایل دانلودشده یک PDF معتبر نیست.');
  }

  const previous = await getCachedPdf(input.userId, input.fileId).catch(() => null);
  const previousUri = previous?.localUri && previous.localUri !== destination ? previous.localUri : null;
  await FileSystem.deleteAsync(destination, { idempotent: true }).catch(() => {});
  try {
    await FileSystem.moveAsync({ from: temporary, to: destination });
  } catch (error) {
    await FileSystem.deleteAsync(temporary, { idempotent: true }).catch(() => {});
    throw error;
  }

  const downloadedAt = new Date().toISOString();
  try {
    await cacheDocument({
      userId: input.userId,
      documentId: input.fileId,
      metadata: {
        ...(input.metadata || {}),
        fileId: input.fileId,
        title: input.title,
        mimeType: input.mimeType,
        sizeBytes: actualSize,
        downloadedAt,
      },
      localUri: destination,
      contentHash: input.contentHash ?? input.expectedSha256 ?? null,
      version: safeVersion,
      sizeBytes: actualSize,
    });
  } catch (error) {
    await FileSystem.deleteAsync(destination, { idempotent: true }).catch(() => {});
    throw error;
  }
  if (previousUri) await FileSystem.deleteAsync(previousUri, { idempotent: true }).catch(() => {});

  return {
    fileId: input.fileId,
    version: safeVersion,
    contentHash: input.contentHash ?? input.expectedSha256 ?? null,
    localUri: destination,
    size: actualSize,
    downloadedAt,
    mimeType: input.mimeType,
    title: input.title,
  };
}
