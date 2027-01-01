import * as FileSystem from 'expo-file-system/legacy';

const CACHE_DIR = `${FileSystem.cacheDirectory ?? FileSystem.documentDirectory}handbook-safety-videos/`;
const MAX_VIDEOS = 3;
const MAX_BYTES = 250 * 1024 * 1024;

async function ensureDir() {
  const info = await FileSystem.getInfoAsync(CACHE_DIR);
  if (!info.exists) await FileSystem.makeDirectoryAsync(CACHE_DIR, { intermediates: true });
}

function fileNameFor(url: string): string {
  return url.replace(/[^a-z0-9]/gi, '_').slice(-80) + '.mp4';
}

export async function getCachedVideoUri(url: string): Promise<string | null> {
  if (!url) return null;
  await ensureDir();
  const path = `${CACHE_DIR}${fileNameFor(url)}`;
  const info = await FileSystem.getInfoAsync(path);
  return info.exists ? path : null;
}

export async function cacheVideo(url: string): Promise<string | null> {
  if (!url) return null;
  await ensureDir();
  const path = `${CACHE_DIR}${fileNameFor(url)}`;
  const info = await FileSystem.getInfoAsync(path);
  if (info.exists) return path;
  try {
    const result = await FileSystem.downloadAsync(url, path);
    if (result.status >= 400) {
      await FileSystem.deleteAsync(path, { idempotent: true });
      return null;
    }
    await evictOldVideos(path);
    return path;
  } catch {
    await FileSystem.deleteAsync(path, { idempotent: true });
    return null;
  }
}

export async function evictOldVideos(keepPath?: string) {
  await ensureDir();
  const dir = await FileSystem.readDirectoryAsync(CACHE_DIR);
  const entries = await Promise.all(
    dir.map(async (name) => {
      const path = `${CACHE_DIR}${name}`;
      const info: any = await FileSystem.getInfoAsync(path);
      return { name, path, size: info.size ?? 0, mtime: info.modificationTime ?? 0, isDir: info.isDirectory ?? false };
    })
  );
  const files = entries.filter((e) => !e.isDir).sort((a, b) => a.mtime - b.mtime);
  let total = files.reduce((s, f) => s + f.size, 0);
  const toDelete: string[] = [];
  // Remove oldest until within limits, never deleting the just-cached file.
  let count = files.length;
  for (const f of files) {
    if (f.path === keepPath) continue;
    if (count <= MAX_VIDEOS && total <= MAX_BYTES) break;
    toDelete.push(f.path);
    total -= f.size;
    count -= 1;
  }
  await Promise.all(toDelete.map((p) => FileSystem.deleteAsync(p, { idempotent: true })));
}

export async function clearVideoCache() {
  await FileSystem.deleteAsync(CACHE_DIR, { idempotent: true });
}