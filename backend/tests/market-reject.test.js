import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

// Admin rejection must move AWAITING_SUPPORT -> REJECTED and return the reserved
// units to stock; it must never touch an order that is already payable/paid.
const state = { status: 'AWAITING_SUPPORT', rejected: false, restocks: 0, note: null };

const makeOrder = (status) => ({
  id: 'order-1',
  orderNumber: 'GH-100001',
  status,
  buyerId: 'buyer-1',
  currency: 'IRR',
  itemsSubtotal: '200',
  taxTotal: '0',
  shippingTotal: '0',
  grandTotal: '200',
  shipProvince: 'Tehran',
  shipCity: 'Tehran',
  shipAddress: 'Some street, number 10',
  buyerPhone: '09120000000',
  giftApplied: false,
  reviewNote: state.note,
  createdAt: new Date(),
  updatedAt: new Date(),
  sellerOrders: [],
});

const tx = {
  marketOrder: {
    findUnique: async () => makeOrder(state.rejected ? 'REJECTED' : state.status),
    updateMany: async ({ where, data }) => {
      if (!(where.status?.in ?? []).includes(state.status)) return { count: 0 };
      state.rejected = true;
      state.note = data.reviewNote;
      return { count: 1 };
    },
  },
  marketOrderItem: {
    findMany: async () => [{ listingId: 'listing-1', quantity: 2 }],
  },
  marketListing: {
    updateMany: async ({ data }) => {
      if (data?.inventoryQuantity?.increment) state.restocks += 1;
      return { count: 1 };
    },
  },
};

const prismaStub = { $transaction: async (callback) => callback(tx) };

mock.module('../src/config/database.js', {
  defaultExport: prismaStub,
  namedExports: { prisma: prismaStub },
});
mock.module('../src/modules/market/market.audit.js', {
  namedExports: { writeAudit: async () => {} },
});
mock.module('../src/modules/market/market.stores.service.js', {
  namedExports: { notifyAdmins: async () => {} },
});
mock.module('../src/services/notification.service.js', {
  namedExports: { createNotification: async () => {} },
});

const { rejectOrderAdmin } = await import('../src/modules/market/market.orders.service.js');

const reset = (status) => {
  state.status = status;
  state.rejected = false;
  state.restocks = 0;
  state.note = null;
};

test('admin rejection marks the order REJECTED and restocks the reservation', async () => {
  reset('AWAITING_SUPPORT');

  const result = await rejectOrderAdmin({ id: 'admin-1', role: 'ADMIN' }, 'order-1', 'قیمت نامعتبر است');

  assert.equal(state.rejected, true);
  assert.equal(state.note, 'قیمت نامعتبر است');
  assert.equal(state.restocks, 1, 'reserved units are returned to inventory');
  assert.equal(result.status, 'REJECTED');
});

test('an order that is already payable cannot be rejected', async () => {
  reset('AWAITING_PAYMENT');

  await assert.rejects(
    () => rejectOrderAdmin({ id: 'admin-1', role: 'ADMIN' }, 'order-1', 'دلیل معتبر'),
    (error) => error.status === 409 && error.code === 'INVALID_ORDER_STATUS',
  );

  assert.equal(state.rejected, false);
  assert.equal(state.restocks, 0, 'stock must not be released twice');
});

test('a paid order cannot be rejected', async () => {
  reset('PAID');

  await assert.rejects(
    () => rejectOrderAdmin({ id: 'admin-1', role: 'ADMIN' }, 'order-1', 'دلیل معتبر'),
    (error) => error.status === 409 && error.code === 'INVALID_ORDER_STATUS',
  );

  assert.equal(state.restocks, 0);
});

test('a reason shorter than three characters is rejected before any write', async () => {
  reset('AWAITING_SUPPORT');

  await assert.rejects(
    () => rejectOrderAdmin({ id: 'admin-1', role: 'ADMIN' }, 'order-1', 'x'),
    (error) => error.status === 400 && error.code === 'INVALID_REASON',
  );

  assert.equal(state.rejected, false);
});