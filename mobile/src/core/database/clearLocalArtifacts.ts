import * as FileSystem from 'expo-file-system/legacy';
import { closeDatabase, getDatabase } from './index';

const DOCUMENTS_FOLDER = 'handbook-documents';

// Tables that hold per-user local state. `sync_state` is keyed by scope instead
// of `owner_user_id`, so it is handled separately below.
const USER_TABLES = [
  'cached_documents',
  'ocr_queue',
  'notebook_entries',
  'form_drafts',
  'calculation_history',
  'search_cache',
  'outbox',
] as const;

// Mirrors the segment rule used when cached documents are written, e.g.
// `${safeFileSegment(userId)}_${safeFileSegment(documentId)}.<uuid>.<ext>` in
// app/document/[id].tsx.
function safeFileSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
}

async function collectUserFiles(userId: string): Promise<Set<string>> {
  const uris = new Set<string>();
  const db = await getDatabase();

  // Cached documents and OCR photos record the exact file they own.
  const rows = await db.getAllAsync<{ local_uri: string | null }>(
    `SELECT local_uri FROM cached_documents WHERE owner_user_id=?
     UNION ALL
     SELECT local_uri FROM ocr_queue WHERE owner_user_id=?`,
    [userId, userId],
  );
  for (const row of rows) {
    if (row.local_uri) uris.add(row.local_uri);
  }

  // Sweep leftovers (for example a download that crashed before its metadata
  // row was committed). Only this user's prefix is removed, so other accounts
  // on the same device keep their offline documents.
  const base = FileSystem.documentDirectory;
  if (base) {
    const directory = `${base}${DOCUMENTS_FOLDER}/`;
    const prefix = `${safeFileSegment(userId)}_`;
    const names = await FileSystem.readDirectoryAsync(directory).catch(() => []);
    for (const name of names) {
      if (name.startsWith(prefix)) uris.add(`${directory}${name}`);
    }
  }

  return uris;
}

export async function clearLocalArtifacts(userId: string): Promise<void> {
  if (!userId) return;

  const uris = await collectUserFiles(userId);
  for (const uri of uris) {
    await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
  }

  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    for (const table of USER_TABLES) {
      await db.runAsync(`DELETE FROM ${table} WHERE owner_user_id=?`, [userId]);
    }
    // transport.ts stores the pull cursor as `user:<id>`.
    await db.runAsync('DELETE FROM sync_state WHERE scope=?', [`user:${userId}`]);
  });

  // Release the connection (and its page cache) after the data is gone.
  await closeDatabase().catch(() => {});
}