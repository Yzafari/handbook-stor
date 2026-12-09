import * as FileSystem from 'expo-file-system';
import { closeDatabase, getDatabase } from './db';

const LOCAL_FOLDERS = ['handbook-documents', 'handbook-ocr'] as const;

const USER_TABLES = [
  'cached_documents',
  'ocr_queue',
  'notebook',
  'forms',
  'history',
  'search_cache',
] as const;

export async function clearLocalArtifacts(userId: string): Promise<void> {
  const base = FileSystem.documentDirectory;

  if (base) {
    for (const folder of LOCAL_FOLDERS) {
      await FileSystem.deleteAsync(`${base}${folder}`, { idempotent: true });
    }
  }

  const db = await getDatabase();

  for (const table of USER_TABLES) {
    await db.runAsync(`DELETE FROM ${table} WHERE user_id = ?`, userId);
  }

  await closeDatabase();
}
