import api from '../utils/api.js';

// Web notebook uses the same server sync contract as mobile (/v1/sync).
// Each web entry gets its own UUID entityId, so it never collides with a
// mobile entry that was created with a different UUID.

const CACHE_KEY = 'gh.notebook.cache.v1';
const QUEUE_KEY = 'gh.notebook.queue.v1';

function readStorage(key, fallback) {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage may be full or disabled; the server copy still exists.
  }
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

export function normalizeAttachments(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item) => item && typeof item === 'object' && typeof item.url === 'string' && item.url.trim())
    .map((item, index) => ({
      id: typeof item.id === 'string' && item.id ? item.id : `att-${index + 1}`,
      kind: item.kind === 'file' ? 'file' : 'image',
      url: item.url,
      name: typeof item.name === 'string' ? item.name : '',
      mimeType: typeof item.mimeType === 'string' ? item.mimeType : '',
      size: Number.isFinite(item.size) ? item.size : 0,
      caption: typeof item.caption === 'string' ? item.caption : '',
    }));
}

function mapServerRecord(record) {
  const payload = record.payload || {};
  return {
    entityId: record.entityId,
    version: Number(record.version) || 0,
    deleted: Boolean(record.deleted),
    title: typeof payload.title === 'string' ? payload.title : '',
    body: typeof payload.body === 'string' ? payload.body : '',
    category: typeof payload.category === 'string' ? payload.category : 'TECHNICAL_REPORTS',
    pinned: Boolean(payload.pinned),
    projectId: typeof payload.projectId === 'string' && payload.projectId ? payload.projectId : '',
    createdAt: typeof payload.createdAt === 'string' && payload.createdAt ? payload.createdAt : record.updatedAt,
    updatedAt: record.updatedAt,
    attachments: normalizeAttachments(payload.attachments),
  };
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
    .map(mapServerRecord)
    .filter((record) => !record.deleted);
}

function readCache() {
  const value = readStorage(CACHE_KEY, []);
  return Array.isArray(value) ? value : [];
}

function writeCache(entries) {
  writeStorage(CACHE_KEY, entries);
}

function readQueue() {
  const value = readStorage(QUEUE_KEY, []);
  return Array.isArray(value) ? value : [];
}

function writeQueue(queue) {
  writeStorage(QUEUE_KEY, queue);
}

export function buildNotebookPayload(input) {
  const payload = {
    entryId: input.entryId,
    title: input.title,
    body: input.body,
    category: input.category || 'TECHNICAL_REPORTS',
    pinned: Boolean(input.pinned),
    createdAt: input.createdAt || new Date().toISOString(),
    attachments: normalizeAttachments(input.attachments),
  };
  if (input.projectId) payload.projectId = input.projectId;
  return payload;
}

function isNetworkFailure(error) {
  if (!error) return false;
  if (!error.response) return true;
  return error.code === 'ERR_NETWORK' || error.message === 'Network Error';
}

function toCacheEntry(entityId, payload, version, updatedAt, syncStatus) {
  return {
    entityId,
    version,
    title: payload.title,
    body: payload.body,
    category: payload.category || 'TECHNICAL_REPORTS',
    pinned: Boolean(payload.pinned),
    projectId: payload.projectId || '',
    createdAt: payload.createdAt || updatedAt,
    updatedAt,
    attachments: normalizeAttachments(payload.attachments),
    syncStatus,
  };
}

function applyLocalOperation(entry, operation, payload, now) {
  const cache = readCache();
  const index = cache.findIndex((item) => item.entityId === entry.entityId);
  if (operation === 'DELETE') {
    writeCache(cache.filter((item) => item.entityId !== entry.entityId));
    return;
  }
  // Keep the last server version so the queued operation's baseVersion stays valid.
  const serverVersion = index >= 0 ? Number(cache[index].version) || 0 : 0;
  const next = toCacheEntry(entry.entityId, { ...payload, createdAt: payload.createdAt || entry.createdAt || now }, serverVersion, now, 'pending');
  if (index >= 0) cache[index] = { ...cache[index], ...next };
  else cache.push(next);
  writeCache(cache);
}

/** Coalesces offline operations per entry so one retry keeps the server version chain valid. */
function enqueueOperation(operation) {
  const queue = readQueue();
  if (operation.operation === 'DELETE') {
    const hadCreate = queue.some((item) => item.entityId === operation.entityId && item.operation === 'CREATE');
    const rest = queue.filter((item) => item.entityId !== operation.entityId);
    if (hadCreate || !operation.baseVersion) {
      writeQueue(rest);
      return;
    }
    rest.push(operation);
    writeQueue(rest);
    return;
  }
  const existingIndex = queue.findIndex((item) => item.entityId === operation.entityId);
  if (existingIndex >= 0) {
    const previous = queue[existingIndex];
    if (previous.operation === 'CREATE') {
      queue[existingIndex] = { ...previous, payload: operation.payload };
    } else {
      queue[existingIndex] = { ...previous, payload: operation.payload };
    }
    writeQueue(queue);
    return;
  }
  queue.push(operation);
  writeQueue(queue);
}

async function pushOperation(operation) {
  const result = await pushSyncOperations([operation]);
  const conflict = result?.conflicts?.find((item) => item.operationId === operation.operationId);
  if (conflict) {
    const error = new Error('این یادداشت روی دستگاه یا نسخه دیگری تغییر کرده است. فهرست تازه‌سازی شد؛ لطفاً تغییرات را دوباره اعمال کنید.');
    error.notebookConflict = true;
    throw error;
  }
  return result;
}

/** Sends queued offline operations to the server. Stops at the first network failure. */
export async function flushNotebookQueue() {
  let queue = readQueue();
  if (!queue.length) return { flushed: 0, remaining: 0 };
  let flushed = 0;
  for (const operation of [...queue]) {
    try {
      await pushOperation(operation);
      queue = queue.filter((item) => item.operationId !== operation.operationId);
      writeQueue(queue);
      flushed += 1;
    } catch (error) {
      if (error?.notebookConflict) {
        // A conflict is a definitive server answer; keep it visible and move on.
        queue = queue.filter((item) => item.operationId !== operation.operationId);
        writeQueue(queue);
        continue;
      }
      if (isNetworkFailure(error)) break;
      // A validation error will never succeed on retry, so drop the operation.
      queue = queue.filter((item) => item.operationId !== operation.operationId);
      writeQueue(queue);
    }
  }
  return { flushed, remaining: readQueue().length };
}

/**
 * Returns entries from the server merged with pending offline operations.
 * When the server is unreachable, cached entries are returned with local status.
 */
export async function loadNotebookEntries() {
  try {
    await flushNotebookQueue();
  } catch {
    // Keep the queue for the next attempt.
  }
  const queue = readQueue();
  try {
    const serverEntries = await pullAllNotebookEntries();
    const cached = readCache();
    const cachedById = new Map(cached.map((item) => [item.entityId, item]));
    const pendingIds = new Set(queue.map((item) => item.entityId));
    const deletedIds = new Set(queue.filter((item) => item.operation === 'DELETE').map((item) => item.entityId));

    const merged = serverEntries
      .filter((item) => !deletedIds.has(item.entityId))
      .map((item) => {
        if (pendingIds.has(item.entityId) && cachedById.has(item.entityId)) {
          return { ...cachedById.get(item.entityId), syncStatus: 'pending' };
        }
        return { ...item, syncStatus: 'synced' };
      });

    for (const operation of queue) {
      if (operation.operation === 'CREATE' && !merged.some((item) => item.entityId === operation.entityId)) {
        const local = cachedById.get(operation.entityId);
        if (local) merged.push({ ...local, syncStatus: 'pending' });
      }
    }
    writeCache(merged);
    return { entries: merged, offline: false, pendingCount: queue.length };
  } catch (error) {
    const cached = readCache();
    const pendingIds = new Set(queue.map((item) => item.entityId));
    const entries = cached
      .filter((item) => !item.deleted)
      .map((item) => ({
        ...item,
        syncStatus: pendingIds.has(item.entityId) ? 'pending' : 'local',
      }));
    return { entries, offline: true, pendingCount: queue.length, error };
  }
}

export function getCachedNotebookEntries() {
  return readCache();
}

export async function saveNotebookEntry(input, existing = null) {
  const now = new Date().toISOString();
  const entityId = existing?.entityId || input.entityId || createOperationId();
  const createdAt = existing?.createdAt || input.createdAt || now;
  const payload = buildNotebookPayload({
    ...input,
    entryId: entityId,
    createdAt,
  });
  const operation = {
    operationId: createOperationId(),
    moduleName: 'notebook',
    entityType: 'NotebookEntry',
    entityId,
    operation: existing && existing.version ? 'UPDATE' : 'CREATE',
    ...(existing && existing.version ? { baseVersion: existing.version } : {}),
    payload,
  };

  let pending = false;
  try {
    await pushOperation(operation);
  } catch (error) {
    if (error?.notebookConflict) throw error;
    if (!isNetworkFailure(error)) throw error;
    pending = true;
    enqueueOperation(operation);
    applyLocalOperation({ entityId, createdAt }, operation.operation, payload, now);
  }

  if (!pending) {
    const cache = readCache();
    const index = cache.findIndex((item) => item.entityId === entityId);
    const version = (index >= 0 ? Number(cache[index].version) || 0 : 0) + 1;
    const next = toCacheEntry(entityId, payload, version, now, 'synced');
    if (index >= 0) cache[index] = { ...cache[index], ...next };
    else cache.push(next);
    writeCache(cache);
  }

  return { entityId, pending };
}

export async function deleteNotebookEntry(entry) {
  const operation = {
    operationId: createOperationId(),
    moduleName: 'notebook',
    entityType: 'NotebookEntry',
    entityId: entry.entityId,
    operation: 'DELETE',
    baseVersion: entry.version,
  };
  let pending = false;
  try {
    await pushOperation(operation);
  } catch (error) {
    if (error?.notebookConflict) throw error;
    if (!isNetworkFailure(error)) throw error;
    pending = true;
    enqueueOperation(operation);
  }
  writeCache(readCache().filter((item) => item.entityId !== entry.entityId));
  return { pending };
}

export async function uploadNotebookAttachment(file) {
  const form = new FormData();
  form.append('file', file);
  const response = await api.post('/v1/notebook/attachments', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  const data = response?.data?.data;
  if (!data?.url) throw new Error('نشانی فایل از سرور دریافت نشد.');
  return data;
}
