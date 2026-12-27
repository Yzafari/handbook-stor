import test from 'node:test';
import assert from 'node:assert/strict';
import {
  userTablesToClear,
  shouldCollectCachedDocumentFiles,
} from '../src/core/database/clearLocalArtifactsPlan.ts';

test('default clears cached_documents (account switch)', () => {
  assert.ok(userTablesToClear().includes('cached_documents'));
  assert.equal(shouldCollectCachedDocumentFiles(), true);
});

test('keeping the file cache skips cached_documents and its files', () => {
  const tables = userTablesToClear({ keepFileCache: true });
  assert.ok(!tables.includes('cached_documents'));
  assert.ok(tables.includes('ocr_queue'));
  assert.ok(tables.includes('notebook_entries'));
  assert.equal(shouldCollectCachedDocumentFiles({ keepFileCache: true }), false);
});