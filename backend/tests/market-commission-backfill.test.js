import test from 'node:test';
import assert from 'node:assert/strict';
import { planCommissionBackfill } from '../scripts/backfill-commission.js';

test('historical rows without a snapshot get the store rate in basis points', () => {
  assert.deepEqual(
    planCommissionBackfill([
      { id: 'so-1', commissionRateBp: null, store: { commissionRate: 5 } },
    ]),
    [{ id: 'so-1', commissionRateBp: 500 }],
  );
});

test('rows that already have a snapshot are left untouched', () => {
  assert.deepEqual(
    planCommissionBackfill([
      { id: 'so-1', commissionRateBp: 700, store: { commissionRate: 5 } },
      { id: 'so-2', commissionRateBp: 0, store: { commissionRate: 5 } },
    ]),
    [],
  );
});

test('rows without a store are skipped, and a null rate backfills to 0', () => {
  assert.deepEqual(
    planCommissionBackfill([
      { id: 'so-1', commissionRateBp: null, store: null },
      { id: 'so-2', commissionRateBp: null, store: { commissionRate: null } },
    ]),
    [{ id: 'so-2', commissionRateBp: 0 }],
  );
});