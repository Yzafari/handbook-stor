import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildListingExtra,
  buildProductFilter,
  buildProductWhere,
  normalizeSort,
  parsePagination,
  PRODUCT_AVAILABLE_FIRST,
  publicListingWhere,
  serializePrice,
  visibleListingWhere,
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

test('buildProductWhere does not require listings by default', () => {
  const where = buildProductWhere({});

  assert.equal('listings' in where, false);
  assert.equal(where.isActive, true);
});

test('normalizeSort defaults unknown sort values to newest', () => {
  assert.equal(normalizeSort('x'), 'newest');
});

test('visibleListingWhere forces visible statuses despite overrides', () => {
  const where = visibleListingWhere({ status: 'HIDDEN' });

  assert.deepEqual(where.status, { in: ['ACTIVE', 'UNAVAILABLE'] });
});

test('publicListingWhere only allows ACTIVE status', () => {
  assert.equal(publicListingWhere().status, 'ACTIVE');
});

test('buildProductWhere uses visible statuses when a listing filter is set', () => {
  const where = buildProductWhere({}, { storeId: 's1' });

  assert.deepEqual(where.listings.some.status, { in: ['ACTIVE', 'UNAVAILABLE'] });
});

test('buildProductWhere requires ACTIVE listings for sellable filters', () => {
  const where = buildProductWhere({}, { priceVerified: true });

  assert.equal(where.listings.some.status, 'ACTIVE');
});

test('PRODUCT_AVAILABLE_FIRST sorts available products first', () => {
  assert.deepEqual(PRODUCT_AVAILABLE_FIRST, { hasAvailable: 'desc' });
});
