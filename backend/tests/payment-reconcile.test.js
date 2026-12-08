// Module mocking (--experimental-test-module-mocks, enabled in the test script)
// lets the payment service run against an in-memory payment store instead of
// Postgres, so the callback/reconciliation decisions can be asserted exactly.
import test, { beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://user:pass@127.0.0.1:5432/db?schema=public';
process.env.JWT_ACCESS_SECRET = 'unit-test-secret-unit-test-secret-1234';
process.env.ENCRYPTION_KEY = 'a'.repeat(64);
process.env.PAYMENT_WEBHOOK_SECRET = 'unit-test-payment-webhook-secret';
process.env.DATACENTER_SIGNING_SECRET = 'unit-test-datacenter-signing-secret';

const { AppError } = await import('../src/utils/response.util.js');

const DAY_MS = 24 * 60 * 60 * 1000;

const state = {
  payments: [],
  subscriptions: [],
  verify: null,
  verifyCalls: 0,
  grants: 0,
};

/** Minimal stand-in for the Prisma filters the payment service builds. */
function matches(payment, where = {}) {
  if (where.id !== undefined && payment.id !== where.id) return false;
  if (typeof where.authority === 'string' && payment.authority !== where.authority) return false;
  if (where.authority?.not === null && payment.authority == null) return false;
  if (where.status?.in && !where.status.in.includes(payment.status)) return false;
  if (where.verifiedAt === null && payment.verifiedAt != null) return false;
  if (where.subscriptionId === null && payment.subscriptionId != null) return false;
  if (where.amountToman?.not === null && payment.amountToman == null) return false;
  if (where.createdAt?.gt && !(payment.createdAt > where.createdAt.gt)) return false;
  if (where.createdAt?.lt && !(payment.createdAt < where.createdAt.lt)) return false;
  return true;
}

const db = {
  payment: {
    async findUnique({ where }) {
      return state.payments.find(payment => matches(payment, where)) ?? null;
    },
    async findMany({ where }) {
      return state.payments.filter(payment => matches(payment, where));
    },
    // Compare-and-set: only rows still matching the WHERE clause are written.
    async updateMany({ where, data }) {
      const affected = state.payments.filter(payment => matches(payment, where));
      for (const payment of affected) Object.assign(payment, data);
      return { count: affected.length };
    },
    async update({ where, data }) {
      const payment = state.payments.find(entry => entry.id === where.id);
      if (!payment) throw new Error('payment not found');
      Object.assign(payment, data);
      return { ...payment };
    },
  },
  plan: {
    async findUnique({ where }) {
      return where.id === 'plan-1' ? { id: 'plan-1', name: 'پلن تست' } : null;
    },
  },
};

db.$transaction = async (run) => run(db);

mock.module(new URL('../src/config/database.js', import.meta.url), {
  defaultExport: db,
  namedExports: { prisma: db },
});

mock.module(new URL('../src/services/zarinpal.service.js', import.meta.url), {
  namedExports: {
    requestPayment: async () => {
      throw new Error('requestPayment is not part of this test');
    },
    verifyPayment: async (args) => {
      state.verifyCalls += 1;
      return state.verify(args);
    },
    getPaymentUrl: (authority) => `https://sandbox.example/${authority}`,
  },
});

// Same contract as the real service: one ACTIVE subscription row that an extra
// grant extends, so "one subscription" means one row and one grant.
mock.module(new URL('../src/services/subscription.service.js', import.meta.url), {
  namedExports: {
    activateSubscription: async (_tx, { userId, planId, durationDays }) => {
      state.grants += 1;
      const active = state.subscriptions.find(subscription => subscription.status === 'ACTIVE');
      if (active) {
        active.planId = planId;
        active.endDate = new Date(active.endDate.getTime() + durationDays * DAY_MS);
        return active;
      }
      const now = new Date();
      const subscription = {
        id: 'subscription-1',
        userId,
        planId,
        status: 'ACTIVE',
        startDate: now,
        endDate: new Date(now.getTime() + durationDays * DAY_MS),
      };
      state.subscriptions.push(subscription);
      return subscription;
    },
  },
});

mock.module(new URL('../src/services/audit.service.js', import.meta.url), {
  namedExports: { logEvent: async () => {} },
});

mock.module(new URL('../src/services/notification.service.js', import.meta.url), {
  namedExports: { createNotification: async () => {} },
});

const { handleCallback, reconcilePayments } = await import('../src/services/payment.service.js');

const MINUTE = 60 * 1000;
const SUBSCRIPTION_ID = 'subscription-1';

function seedPayment(overrides = {}) {
  const payment = {
    id: 'payment-1',
    userId: 'user-1',
    planId: 'plan-1',
    authority: 'A'.padEnd(36, '1'),
    amountToman: 50000,
    durationDays: 30,
    status: 'PENDING',
    verifiedAt: null,
    subscriptionId: null,
    refId: null,
    createdAt: new Date(Date.now() - 10 * MINUTE),
    ...overrides,
  };
  state.payments.push(payment);
  return payment;
}

const transientError = () => new AppError(502, 'PAYMENT_GATEWAY_ERROR', 'خطا در ارتباط با درگاه پرداخت');
const gatewayRejection = (code) => new AppError(400, 'PAYMENT_VERIFICATION_FAILED', 'rejected', { code });
const successfulVerification = () => ({ refId: '201', cardPan: '502229******5995', code: 100 });

beforeEach(() => {
  state.payments = [];
  state.subscriptions = [];
  state.verifyCalls = 0;
  state.grants = 0;
  state.verify = successfulVerification;
});

test('a transient verify failure leaves the payment PENDING and grants nothing', async () => {
  const payment = seedPayment();
  state.verify = async () => {
    throw transientError();
  };

  await assert.rejects(
    () => handleCallback({ authority: payment.authority, status: 'OK' }),
    (error) => {
      assert.equal(error.code, 'PAYMENT_GATEWAY_ERROR');
      return true;
    },
  );

  assert.equal(payment.status, 'PENDING');
  assert.equal(payment.verifiedAt, null);
  assert.equal(state.grants, 0);
});

test('reconciliation retries a transient failure without touching the row', async () => {
  const payment = seedPayment();
  state.verify = async () => {
    throw transientError();
  };

  assert.equal(await reconcilePayments(), 0);
  assert.equal(state.verifyCalls, 1);
  assert.equal(payment.status, 'PENDING');
  assert.equal(state.grants, 0);
});

test('a definitive gateway rejection marks the payment FAILED', async () => {
  const payment = seedPayment();
  state.verify = async () => {
    throw gatewayRejection(-51);
  };

  await assert.rejects(
    () => handleCallback({ authority: payment.authority, status: 'OK' }),
    (error) => {
      assert.equal(error.code, 'PAYMENT_VERIFICATION_FAILED');
      return true;
    },
  );
  assert.equal(payment.status, 'FAILED');

  // Reconciling again must not grant a subscription for a rejected payment.
  assert.equal(await reconcilePayments(), 0);
  assert.equal(payment.status, 'FAILED');
  assert.equal(state.grants, 0);
});

test('a non-definitive gateway code is not treated as a rejection', async () => {
  const payment = seedPayment();
  state.verify = async () => {
    throw gatewayRejection(-52);
  };

  await assert.rejects(() => handleCallback({ authority: payment.authority, status: 'OK' }));
  assert.equal(payment.status, 'PENDING');
  assert.equal(state.grants, 0);
});

test('reconciliation recovers a paid payment exactly once', async () => {
  const payment = seedPayment();

  assert.equal(await reconcilePayments(), 1);
  assert.equal(payment.status, 'SUCCESS');
  assert.equal(payment.refId, '201');
  assert.ok(payment.verifiedAt instanceof Date);
  assert.equal(payment.subscriptionId, SUBSCRIPTION_ID);
  assert.equal(state.grants, 1);
  assert.equal(state.subscriptions.length, 1);

  // A second pass finds nothing to claim and must not extend the subscription.
  assert.equal(await reconcilePayments(), 0);
  assert.equal(state.grants, 1);
  assert.equal(state.subscriptions.length, 1);
});

test('the callback and reconciliation together grant one subscription', async () => {
  const payment = seedPayment();

  const first = await handleCallback({ authority: payment.authority, status: 'OK' });
  const second = await reconcilePayments();

  assert.equal(first.subscriptionId, SUBSCRIPTION_ID);
  assert.equal(second, 0);
  assert.equal(payment.status, 'SUCCESS');
  assert.equal(state.grants, 1);
});

test('two callbacks holding the same PENDING row still grant one subscription', { timeout: 10000 }, async () => {
  const payment = seedPayment();

  // Hold both callbacks at their first read so both reach finalizePayment with
  // the same PENDING snapshot; only the compare-and-set can pick a winner.
  const read = db.payment.findUnique;
  let reads = 0;
  let openGate;
  const gate = new Promise((resolve) => {
    openGate = resolve;
  });
  db.payment.findUnique = async (args) => {
    const row = await read(args);
    if (++reads === 2) openGate();
    await gate;
    return row;
  };

  try {
    const results = await Promise.all([
      handleCallback({ authority: payment.authority, status: 'OK' }),
      handleCallback({ authority: payment.authority, status: 'OK' }),
    ]);

    assert.equal(state.grants, 1);
    assert.equal(state.subscriptions.length, 1);
    assert.equal(payment.subscriptionId, SUBSCRIPTION_ID);
    // One callback claimed the row, the other lost the compare-and-set.
    assert.deepEqual(results.map((result) => result.alreadyProcessed).sort(), [false, true]);
    assert.ok(results.every((result) => result.subscriptionId === SUBSCRIPTION_ID));
  } finally {
    db.payment.findUnique = read;
  }
});

test('reconciliation walks every batch', async () => {
  const rows = Array.from({ length: 7 }, (_, index) =>
    seedPayment({
      id: `payment-${index + 1}`,
      authority: `${'B'.padEnd(35, '0')}${index}`,
    }),
  );

  assert.equal(await reconcilePayments({ limit: 50, concurrency: 3 }), 7);
  assert.equal(state.verifyCalls, 7);
  assert.equal(state.grants, 7);
  assert.equal(state.subscriptions.length, 1);
  assert.ok(rows.every((row) => row.status === 'SUCCESS' && row.subscriptionId === SUBSCRIPTION_ID));
});

test('only recent unverified payments are reconsidered', async () => {
  const recent = seedPayment({ id: 'recent', authority: 'B'.padEnd(36, '2') });
  const tooFresh = seedPayment({ id: 'fresh', authority: 'C'.padEnd(36, '3'), createdAt: new Date(Date.now() - 30 * 1000) });
  const tooOld = seedPayment({ id: 'old', authority: 'D'.padEnd(36, '4'), createdAt: new Date(Date.now() - 7 * 60 * MINUTE) });
  const alreadyPaid = seedPayment({ id: 'paid', authority: 'E'.padEnd(36, '5'), status: 'SUCCESS', verifiedAt: new Date() });

  assert.equal(await reconcilePayments(), 1);
  assert.equal(state.verifyCalls, 1);

  assert.equal(recent.status, 'SUCCESS');
  assert.equal(tooFresh.status, 'PENDING');
  assert.equal(tooOld.status, 'PENDING');
  assert.equal(alreadyPaid.status, 'SUCCESS');
  assert.equal(state.grants, 1);
});
