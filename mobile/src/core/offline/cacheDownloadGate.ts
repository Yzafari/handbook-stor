/** Pure helpers for gating new offline-cache downloads. */

const BLOCKED_MESSAGE = 'اشتراک منقضی شده است؛ دانلود فایل جدید امکان‌پذیر نیست.';

let blocked = false;

export function setCacheDownloadsBlocked(value: boolean): void {
  blocked = Boolean(value);
}

export function isCacheDownloadBlocked(): boolean {
  return blocked;
}

export function getCacheDownloadBlockedMessage(): string {
  return BLOCKED_MESSAGE;
}

export function assertCacheDownloadAllowed(): void {
  if (blocked) throw new Error(BLOCKED_MESSAGE);
}

export function resetCacheDownloadGate(): void {
  blocked = false;
}