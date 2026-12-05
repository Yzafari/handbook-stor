import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildListingExtra,
  buildProductFilter,
  buildProductWhere,
  normalizeSort,
  parsePagination,
  publicListingWhere,
  serializePrice,
} from '../src/modules/market/market.logic.js';

test('publicListingWhere enforces public status despite overrides', () => {
  const where = publicListingWhere({
    status: 'INACTIVE',
    store: { status: 'PENDING' },
  });

  assert.equal(where.status, 'ACTIVE');
  assert.equal(where.store.status, 'APPROVED');
});

test('serializePrice only exposes verified, non-null prices', () => {
  assert.deepEqual(serializePrice({ price: 42, priceVerified: false }), {
    amount: null,
    currency: 'IRR',
    verified: false,
    label: 'استعلام قیمت',
  });
  assert.deepEqual(serializePrice({ price: null, priceVerified: true }), {
    amount: null,
    currency: 'IRR',
    verified: false,
    label: 'استعلام قیمت',
  });
  assert.deepEqual(serializePrice({ price: 42, priceVerified: true }), {
    amount: '42',
    currency: 'IRR',
    verified: true,
  });
});

test('parsePagination clamps limits and defaults invalid pages and limits', () => {
  assert.deepEqual(parsePagination({ page: '1', limit: '100' }), {
    page: 1,
    limit: 50,
    skip: 0,
  });

  for (const page of ['abc', '0', '-5']) {
    assert.deepEqual(parsePagination({ page, limit: '20' }), {
      page: 1,
      limit: 20,
      skip: 0,
    });
  }

  assert.deepEqual(parsePagination({ page: '1', limit: 'abc' }), {
    page: 1,
    limit: 20,
    skip: 0,
  });
});

test('buildListingExtra ignores invalid price bounds and verifies valid bounds', () => {
  assert.deepEqual(
    buildListingExtra({ minPrice: Number.NaN, maxPrice: -1 }),
    {},
  );

  assert.deepEqual(buildListingExtra({ minPrice: 10 }), {
    price: { gte: 10 },
    priceVerified: true,
  });
});

test('buildProductFilter omits OR for whitespace-only search', () => {
  assert.equal('OR' in buildProductFilter({ q: '  ' }), false);
});

test('buildProductWhere includes a public listing constraint', () => {
  const where = buildProductWhere({});

  assert.equal(where.listings.some.store.status, 'APPROVED');
});

test('normalizeSort defaults unknown sort values to newest', () => {
  assert.equal(normalizeSort('x'), 'newest');
});
