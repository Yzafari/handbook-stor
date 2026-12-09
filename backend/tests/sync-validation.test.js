import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { registerSyncEntity, clearSyncEntitiesForTests } from '../src/core/sync-entity-registry.js';
import notebookAdapter from '../src/modules/notebook/sync-adapter.js';

// Valid operations must reach the database, so applyOne is stubbed to throw a
// sentinel: seeing the sentinel proves validation and quota checks passed.
const DB_SENTINEL = 'db-reached';
const fakePrisma = {
  $transaction: async () => { throw new Error(DB_SENTINEL); },
  syncOperation: { findUnique: async () => null },
};
const fakeRedis = { incrBy: async () => 1, expire: async () => 1 };

mock.module('../src/config/database.js', { defaultExport: fakePrisma, namedExports: { prisma: fakePrisma } });
mock.module('../src/config/redis.js', { defaultExport: fakeRedis, namedExports: { redis: fakeRedis } });

const { pushOperations } = await import('../src/modules/sync/sync.service.js');

// The registry only knows entities whose module manifest was discovered; in a
// unit test we register the notebook entity the same way the registry does.
clearSyncEntitiesForTests();
registerSyncEntity({ moduleName: 'notebook', entityType: 'NotebookEntry', validatePayload: notebookAdapter.NotebookEntry });

const baseOperation = (overrides = {}) => ({
  operationId: '11111111-1111-4111-8111-111111111111',
  moduleName: 'notebook',
  entityType: 'NotebookEntry',
  entityId: 'entry-1',
  operation: 'CREATE',
  payload: { entryId: 'entry-1', title: 'عنوان', body: 'متن' },
  ...overrides,
});

test('push rejects an operation for a module that did not register a sync entity', async () => {
  await assert.rejects(
    pushOperations('user-1', [baseOperation({ moduleName: 'ghost-module' })]),
    error => error.status === 400 && error.code === 'UNSUPPORTED_SYNC_MODULE',
  );
});

test('push rejects an unregistered entity type of a registered module', async () => {
  await assert.rejects(
    pushOperations('user-1', [baseOperation({ entityType: 'GhostEntry' })]),
    error => error.status === 400 && error.code === 'UNSUPPORTED_SYNC_MODULE',
  );
});

test('push rejects a payload that violates the module adapter contract', async () => {
  await assert.rejects(
    pushOperations('user-1', [baseOperation({ payload: { entryId: 'entry-1', title: '', body: 'متن' } })]),
    error => error.status === 400 && error.code === 'INVALID_SYNC_PAYLOAD',
  );
});

test('push accepts a payload that satisfies the module adapter contract', async () => {
  await assert.rejects(
    pushOperations('user-1', [baseOperation()]),
    error => error.message === DB_SENTINEL,
  );
});