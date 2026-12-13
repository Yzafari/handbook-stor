import test from 'node:test';
import assert from 'node:assert/strict';
import { mock } from 'node:test';

// The service imports Prisma and several market services at module load; the
// helper under test is pure, so stub those modules to keep the test DB-free.
const noop = () => {};
mock.module('../src/config/database.js', {
  defaultExport: { $transaction: noop, marketOrder: {}, marketCartItem: {} },
  namedExports: { prisma: { $transaction: noop } },
});

const { nextStatusAfterShipping, isShippingEditable } = await import('../src/modules/market/market.orders.service.js');

test('setting shipping on an unreviewed order makes it payable', () => {
  assert.equal(nextStatusAfterShipping('AWAITING_SUPPORT'), 'AWAITING_PAYMENT');
});

test('setting shipping on an already payable order keeps it payable', () => {
  assert.equal(nextStatusAfterShipping('AWAITING_PAYMENT'), 'AWAITING_PAYMENT');
});

test('the status after shipping is always payable', () => {
  // Settled orders never reach this helper: setOrderShipping rejects them with
  // isShippingEditable (next test) and the write is a compare-and-set on the
  // editable statuses, so the helper has no previous status to preserve.
  for (const status of ['AWAITING_SUPPORT', 'AWAITING_PAYMENT', 'PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'COMPLETED', 'CANCELLED', 'REFUNDED']) {
    assert.equal(nextStatusAfterShipping(status), 'AWAITING_PAYMENT');
  }
});

test('shipping stays editable only before payment', () => {
  assert.equal(isShippingEditable('AWAITING_SUPPORT'), true);
  assert.equal(isShippingEditable('AWAITING_PAYMENT'), true);
  for (const status of ['PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'COMPLETED', 'CANCELLED', 'REFUNDED', 'REJECTED']) {
    assert.equal(isShippingEditable(status), false, `${status} must not accept a shipping edit`);
  }
});