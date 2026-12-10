import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

const state = {
  threshold: '1000',
  orders: [],
  claimCount: 1,
  activateThrows: false,
  activations: [],
  resets: 0,
  adminNotices: 0,
};

const prismaStub = {
  marketSetting: {
    findUnique: async () => ({ key: 'gift.threshold', value: state.threshold }),
  },
  marketOrder: {
    findMany: async () => state.orders,
    updateMany: async ({ data }) => {
      if (data?.giftApplied === true) return { count: state.claimCount };
      if (data?.giftApplied === false) {
        state.resets += 1;
        return { count: 1 };
      }
      return { count: 0 };
    },
  },
  plan: {
    findFirst: async () => ({ id: 'plan-max' }),
  },
  $transaction: async () => {
    throw new Error('not used in these tests');
  },
};

mock.module('../src/config/database.js', {
  defaultExport: prismaStub,
  namedExports: { prisma: prismaStub },
});
mock.module('../src/modules/market/market.stores.service.js', {
  namedExports: {
    notifyAdmins: async () => {
      state.adminNotices += 1;
    },
  },
});
mock.module('../src/services/subscription.service.js', {
  namedExports: {
    activateSubscription: async (_client, payload) => {
      if (state.activateThrows) throw new Error('subscription write failed');
      state.activations.push(payload);
    },
  },
});

const { isGiftEligible, retryPendingPurchaseGifts } = await import(
  '../src/modules/market/market.payment.service.js'
);

const reset = () => {
  state.threshold = '1000';
  state.orders = [{ id: 'order-1', orderNumber: 'GH-1', buyerId: 'buyer-1', grandTotal: '1500' }];
  state.claimCount = 1;
  state.activateThrows = false;
  state.activations = [];
  state.resets = 0;
  state.adminNotices = 0;
};

test('gift requires a positive threshold and a total at or above it', () => {
  assert.equal(isGiftEligible(1_000_000, 500_000), true);
  assert.equal(isGiftEligible(500_000, 500_000), true);
  assert.equal(isGiftEligible(499_999, 500_000), false);
  assert.equal(isGiftEligible(10_000_000, 0), false);
  assert.equal(isGiftEligible('not-a-number', 100), false);
});

test('the scheduled retry claims and grants a pending gift once', async () => {
  reset();

  const granted = await retryPendingPurchaseGifts();

  assert.equal(granted, 1);
  assert.deepEqual(state.activations, [
    { userId: 'buyer-1', planId: 'plan-max', durationDays: 180 },
  ]);
  assert.equal(state.resets, 0);
});

test('a failed grant releases the claim so a later retry can succeed', async () => {
  reset();
  state.activateThrows = true;

  const granted = await retryPendingPurchaseGifts();

  assert.equal(granted, 0);
  assert.equal(state.resets, 1, 'giftApplied is reset to false');
  assert.equal(state.adminNotices, 1, 'admins are told about the failure');
});

test('a disabled gift threshold does nothing', async () => {
  reset();
  state.threshold = '0';

  assert.equal(await retryPendingPurchaseGifts(), 0);
  assert.equal(state.activations.length, 0);
});