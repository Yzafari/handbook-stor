/** Pure helpers describing what clearLocalArtifacts clears. */

export const ALL_USER_TABLES = [
  'cached_documents',
  'ocr_queue',
  'notebook_entries',
  'form_drafts',
  'calculation_history',
  'search_cache',
  'outbox',
] as const;

export type ClearLocalArtifactsOptions = { keepFileCache?: boolean };

/** Tables cleared on logout/account-switch unless the file cache must be kept. */
export function userTablesToClear(options?: ClearLocalArtifactsOptions): string[] {
  const keepFileCache = Boolean(options?.keepFileCache);
  return ALL_USER_TABLES.filter((table) => !(keepFileCache && table === 'cached_documents'));
}

/** Whether collectUserFiles should read cached_documents.local_uri. */
export function shouldCollectCachedDocumentFiles(options?: ClearLocalArtifactsOptions): boolean {
  return !Boolean(options?.keepFileCache);
}