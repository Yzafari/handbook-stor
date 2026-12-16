import api from '../utils/api.js';

// Web notebook uses the same server sync contract as mobile (/v1/sync).
// Each web entry gets its own UUID entityId, so it never collides with a
// mobile entry that was created with a different UUID.
export async function pullNotebookChanges({ cursor, limit = 100 } = {}) {
  const params = { limit };
  if (cursor) params.cursor = cursor;
  const response = await api.get('/v1/sync/pull', { params });
  return {
    items: response?.data?.data ?? [],
    meta: response?.data?.meta ?? { nextCursor: null, hasMore: false },
  };
}

export async function pushSyncOperations(operations) {
  const response = await api.post('/v1/sync/push', { operations });
  return response?.data?.data;
}

export async function getSyncRecord(entityId) {
  const response = await api.get(
    `/v1/sync/record/notebook/NotebookEntry/${encodeURIComponent(entityId)}`,
  );
  return response?.data?.data;
}

export async function getSyncStatus() {
  const response = await api.get('/v1/sync/status');
  return response?.data?.data;
}

// Pulls every notebook entry of the signed-in user (no server cursor is kept
// on the web side to avoid mixing pagination state with mobile devices).
export async function pullAllNotebookEntries() {
  const records = [];
  let cursor;
  let guard = 0;
  do {
    const page = await pullNotebookChanges({ cursor, limit: 100 });
    records.push(...page.items);
    cursor = page.meta?.nextCursor ?? null;
    guard += 1;
  } while (cursor && guard < 50);

  return records
    .filter((record) => record.moduleName === 'notebook' && record.entityType === 'NotebookEntry')
    .map((record) => ({
      entityId: record.entityId,
      version: Number(record.version) || 0,
      deleted: Boolean(record.deleted),
      title: typeof record.payload?.title === 'string' ? record.payload.title : '',
      body: typeof record.payload?.body === 'string' ? record.payload.body : '',
      updatedAt: record.updatedAt,
    }))
    .filter((record) => !record.deleted);
}

export function createOperationId() {
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    try {
      return cryptoObj.randomUUID();
    } catch {
      // fall through
    }
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = (Math.random() * 16) | 0;
    const value = char === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}
