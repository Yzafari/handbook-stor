import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

const state = {
  setting: { value: 7 },
  createdAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
  activeSubscription: null,
};

const prismaStub = {
  marketSetting: {
    findUnique: async ({ where }) => {
      if (where.key !== 'trial.days') return null;
      if (state.setting === 'throw') throw new Error('settings unavailable');
      return state.setting;
    },
  },
  user: {
    findUnique: async () => ({ createdAt: state.createdAt }),
  },
  subscription: {
    findFirst: async () => state.activeSubscription,
  },
};

mock.module('../src/config/database.js', {
  defaultExport: prismaStub,
  namedExports: { prisma: prismaStub },
});

const { getMyPurchaseAccess } = await import('../src/modules/market/market.orders.service.js');
const { getTrialDays } = await import('../src/modules/market/market.settings.service.js');

const reset = () => {
  state.setting = { value: 7 };
  state.createdAt = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
  state.activeSubscription = null;
};

test('trial access uses trial.days from MarketSetting, not a constant', async () => {
  reset();
  state.setting = { value: 1 };
  assert.deepEqual(await getMyPurchaseAccess({ id: 'u1' }), { allowed: false, reason: 'NONE' });

  state.setting = { value: 5 };
  assert.deepEqual(await getMyPurchaseAccess({ id: 'u1' }), { allowed: true, reason: 'TRIAL' });

  state.setting = { value: 0 };
  assert.deepEqual(await getMyPurchaseAccess({ id: 'u1' }), { allowed: false, reason: 'NONE' });
});

test('missing or invalid setting falls back to 7 days', async () => {
  reset();
  state.setting = null;
  assert.equal(await getTrialDays(), 7);

  state.setting = { value: 999 };
  assert.equal(await getTrialDays(), 7);

  state.setting = { value: 'abc' };
  assert.equal(await getTrialDays(), 7);

  state.setting = 'throw';
  assert.equal(await getTrialDays(), 7);
});

test('active subscription still allows purchase when trial is off', async () => {
  reset();
  state.setting = { value: 0 };
  state.activeSubscription = { id: 'sub-1' };
  assert.deepEqual(await getMyPurchaseAccess({ id: 'u1' }), { allowed: true, reason: 'SUBSCRIPTION' });
});
