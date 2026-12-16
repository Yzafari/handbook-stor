import test from 'node:test';
import assert from 'node:assert/strict';
import { mock } from 'node:test';

const loggerCalls = [];
let searchImpl = async () => ({ items: [], nextCursor: null, hasMore: false });

mock.module('../src/utils/logger.util.js', {
  defaultExport: {
    error: (...args) => loggerCalls.push(args),
    info: () => {},
    warn: () => {},
  },
});

mock.module('../src/modules/search/search.service.js', {
  namedExports: {
    searchDocuments: (...args) => searchImpl(...args),
  },
});

const { search } = await import('../src/modules/search/search.controller.js');

function invokeSearch(req) {
  return new Promise((resolve, reject) => {
    const headers = {};
    const res = {
      statusCode: null,
      body: null,
      setHeader(key, value) {
        headers[key] = value;
      },
      getHeader(key) {
        return headers[key];
      },
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        this.body = body;
        resolve({ status: this.statusCode, body, headers });
        return this;
      },
    };
    search(req, res, (error) => reject(error));
  });
}

test('search engine unavailable returns 200 + searchEnabled:false, header, and structured error log', async () => {
  loggerCalls.length = 0;
  searchImpl = async () => {
    const error = new Error('connection refused');
    error.status = 503;
    error.code = 'SEARCH_UNAVAILABLE';
    throw error;
  };

  const { status, body, headers } = await invokeSearch({
    query: { q: 'کابل' },
    user: { id: 'user-1' },
    requestId: 'req-123',
  });

  assert.equal(status, 200);
  assert.deepEqual(body.data, []);
  assert.equal(body.meta.searchEnabled, false);
  assert.equal(headers['X-Search-Status'], 'degraded');
  assert.equal(loggerCalls.length, 1);
  assert.equal(loggerCalls[0][0], 'SEARCH_ENGINE_UNAVAILABLE');
  assert.equal(loggerCalls[0][1].code, 'SEARCH_ENGINE_UNAVAILABLE');
  assert.equal(loggerCalls[0][1].requestId, 'req-123');
  assert.equal(loggerCalls[0][1].userId, 'user-1');
  assert.equal(loggerCalls[0][1].query, 'کابل');
  assert.equal(loggerCalls[0][1].error, 'connection refused');
});

test('search success does not set degraded header or log an error', async () => {
  loggerCalls.length = 0;
  searchImpl = async () => ({ items: [{ id: 'doc-1' }], nextCursor: null, hasMore: false });

  const { status, body, headers } = await invokeSearch({
    query: { q: 'کابل' },
    user: { id: 'user-1' },
    requestId: 'req-456',
  });

  assert.equal(status, 200);
  assert.equal(body.meta.searchEnabled, true);
  assert.equal(headers['X-Search-Status'], undefined);
  assert.equal(loggerCalls.length, 0);
});
