import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

// The service graph imports Prisma at module load; the helper under test is pure.
const prismaStub = { $transaction: async () => { throw new Error('not used'); } };
mock.module('../src/config/database.js', {
  defaultExport: prismaStub,
  namedExports: { prisma: prismaStub },
});

const { aggregateListingQuantities } = await import('../src/modules/market/market.orders.service.js');

test('quantities for the same listing are summed and rows are id-sorted', () => {
  assert.deepEqual(
    aggregateListingQuantities([
      { listingId: 'b', quantity: 2 },
      { listingId: 'a', quantity: 1 },
      { listingId: 'b', quantity: 3 },
    ]),
    [{ listingId: 'a', quantity: 1 }, { listingId: 'b', quantity: 5 }],
  );
});

test('invalid quantities and missing listing ids are ignored', () => {
  assert.deepEqual(
    aggregateListingQuantities([
      { listingId: 'a', quantity: 0 },
      { listingId: 'a', quantity: 1.5 },
      { listingId: '', quantity: 2 },
      { quantity: 4 },
      { listingId: 'c', quantity: 4 },
    ]),
    [{ listingId: 'c', quantity: 4 }],
  );
});

test('an empty cart aggregates to no reservations', () => {
  assert.deepEqual(aggregateListingQuantities([]), []);
  assert.deepEqual(aggregateListingQuantities(), []);
});