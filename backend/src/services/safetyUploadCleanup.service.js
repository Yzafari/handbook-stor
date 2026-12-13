import fs from 'node:fs/promises';
import path from 'node:path';
import { UPLOADS_DIR } from '../config/paths.js';

// Safety videos are only needed while the Bale message with the link is fresh.
// Older files are removed so the upload disk does not grow without limit.
export const SAFETY_UPLOAD_MAX_AGE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Delete files in the safety upload folder that are older than `maxAgeDays`.
 * A missing folder is not an error: nothing has been uploaded yet.
 *
 * @returns {Promise<{ directory: string, scanned: number, deleted: number, failed: number, deletedFiles: string[] }>}
 */
export async function cleanupSafetyUploads({
  directory = path.join(UPLOADS_DIR, 'safety'),
  maxAgeDays = SAFETY_UPLOAD_MAX_AGE_DAYS,
  now = Date.now(),
} = {}) {
  const cutoff = now - maxAgeDays * DAY_MS;
  const result = { directory, scanned: 0, deleted: 0, failed: 0, deletedFiles: [] };

  let entries;
  try {
    entries = await fs.readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error?.code === 'ENOENT') return result;
    throw error;
  }

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    result.scanned += 1;

    const filePath = path.join(directory, entry.name);
    try {
      const stat = await fs.stat(filePath);
      if (stat.mtimeMs > cutoff) continue;
      await fs.unlink(filePath);
      result.deleted += 1;
      result.deletedFiles.push(entry.name);
    } catch (error) {
      if (error?.code === 'ENOENT') continue;
      result.failed += 1;
    }
  }

  return result;
}
