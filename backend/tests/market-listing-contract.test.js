import test from 'node:test';
import assert from 'node:assert/strict';
import { mock } from 'node:test';

// market.service.js imports Prisma at module load; the functions under test
// are pure, so stub the database module to keep the test DB-free.
mock.module('../src/config/database.js', {
  defaultExport: {},
  namedExports: { prisma: {} },
});

const { listingSelect, toPublicListing } = await import(
  '../src/modules/market/market.service.js'
);

test('public listing select requests id and minOrderQuantity', () => {
  const select = listingSelect();
  assert.equal(select.id, true);
  assert.equal(select.minOrderQuantity, true);
});

test('public listing response carries id and minOrderQuantity', () => {
  const listing = toPublicListing({
    id: 'listing-1',
    price: 150000,
    priceVerified: true,
    currency: 'IRR',
    lastPriceUpdate: null,
    availability: 'IN_STOCK',
    inventoryQuantity: 12,
    minOrderQuantity: 3,
    store: { id: 'store-1', code: 'S1', name: 'فروشگاه' },
  });

  assert.equal(listing.id, 'listing-1');
  assert.equal(listing.minOrderQuantity, 3);
  assert.equal(listing.availability, 'IN_STOCK');
});
