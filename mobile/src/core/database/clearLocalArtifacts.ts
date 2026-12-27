import * as FileSystem from 'expo-file-system/legacy';
import { closeDatabase, getDatabase } from './index';
import { userTablesToClear, shouldCollectCachedDocumentFiles } from './clearLocalArtifactsPlan';

const DOCUMENTS_FOLDER = 'handbook-documents';

// Mirrors the segment rule used when cached documents are written, e.g.
// `${safeFileSegment(userId)}_${safeFileSegment(documentId)}.<uuid>.<ext>` in
// app/document/[id].tsx.
function safeFileSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
}

export type ClearLocalArtifactsOptions = { keepFileCache?: boolean };

async function collectUserFiles(userId: string, options?: ClearLocalArtifactsOptions): Promise<Set<string>> {
  const uris = new Set<string>();
  const db = await getDatabase();

  // Cached documents and OCR photos record the exact file they own.
  if (shouldCollectCachedDocumentFiles(options)) {
    const rows = await db.getAllAsync<{ local_uri: string | null }>(
      `SELECT local_uri FROM cached_documents WHERE owner_user_id=?`,
      [userId],
    );
    for (const row of rows) {
      if (row.local_uri) uris.add(row.local_uri);
    }
  }

  const ocrRows = await db.getAllAsync<{ local_uri: string | null }>(
    `SELECT local_uri FROM ocr_queue WHERE owner_user_id=?`,
    [userId],
  );
  for (const row of ocrRows) {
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

export async function clearLocalArtifacts(userId: string, options?: ClearLocalArtifactsOptions): Promise<void> {
  if (!userId) return;

  const uris = await collectUserFiles(userId, options);
  for (const uri of uris) {
    await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
  }

  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    for (const table of userTablesToClear(options)) {
      await db.runAsync(`DELETE FROM ${table} WHERE owner_user_id=?`, [userId]);
    }
    // transport.ts stores the pull cursor as `user:<id>`.
    await db.runAsync('DELETE FROM sync_state WHERE scope=?', [`user:${userId}`]);
  });

  // Release the connection (and its page cache) after the data is gone.
  await closeDatabase().catch(() => {});
}