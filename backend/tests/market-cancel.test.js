import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

// cancelMyOrder must reject AWAITING_PAYMENT (a gateway payment may be in
// flight) and only accept AWAITING_SUPPORT. The fake transaction mirrors the
// status filter the service sends to Prisma.
const state = {
  status: 'AWAITING_SUPPORT',
  cancelled: false,
  stockIncrements: 0,
  seenStatuses: null,
};

const order = (status) => ({
  id: 'order-1',
  orderNumber: 'GH-100001',
  status,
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
  createdAt: new Date(),
  updatedAt: new Date(),
  sellerOrders: [],
});

const tx = {
  marketOrder: {
    findFirst: async () => ({ id: 'order-1', orderNumber: 'GH-100001', status: state.status }),
    updateMany: async ({ where }) => {
      state.seenStatuses = where.status?.in ?? null;
      if (!(where.status?.in ?? []).includes(state.status)) return { count: 0 };
      state.cancelled = true;
      return { count: 1 };
    },
    findUnique: async () => order('CANCELLED'),
  },
  marketOrderItem: {
    findMany: async () => [{ listingId: 'listing-1', quantity: 2 }],
  },
  marketListing: {
    updateMany: async ({ data }) => {
      if (data?.inventoryQuantity?.increment) state.stockIncrements += 1;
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

const { cancelMyOrder } = await import('../src/modules/market/market.orders.service.js');

const reset = (status) => {
  state.status = status;
  state.cancelled = false;
  state.stockIncrements = 0;
  state.seenStatuses = null;
};

test('buyers cannot cancel an order that is awaiting payment', async () => {
  reset('AWAITING_PAYMENT');

  await assert.rejects(
    () => cancelMyOrder('buyer-1', 'order-1'),
    (error) => error.status === 409 && error.code === 'INVALID_ORDER_STATUS',
  );

  assert.deepEqual(state.seenStatuses, ['AWAITING_SUPPORT'], 'only AWAITING_SUPPORT is cancelable');
  assert.equal(state.cancelled, false);
  assert.equal(state.stockIncrements, 0, 'stock must not be released for an in-flight payment');
});

test('buyers can still cancel an order that is awaiting support', async () => {
  reset('AWAITING_SUPPORT');

  const result = await cancelMyOrder('buyer-1', 'order-1');

  assert.equal(state.cancelled, true);
  assert.equal(state.stockIncrements, 1, 'reserved units are returned to inventory');
  assert.equal(result.status, 'CANCELLED');
});