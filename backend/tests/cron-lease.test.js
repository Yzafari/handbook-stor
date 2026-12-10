import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

const state = { claim: 1, jobCalls: 0, releases: 0, claimWhere: null, claimData: null };

const prismaStub = {
  cronLease: {
    upsert: async () => ({}),
    updateMany: async ({ where, data }) => {
      if (data?.lockedUntil === null) {
        state.releases += 1;
        return { count: 1 };
      }
      state.claimWhere = where;
      state.claimData = data;
      return { count: state.claim };
    },
  },
  $transaction: async () => {
    throw new Error('the lease path must not open a transaction');
  },
};

mock.module('../src/config/database.js', {
  defaultExport: prismaStub,
  namedExports: { prisma: prismaStub },
});
mock.module('../src/config/redis.js', {
  defaultExport: { set: async () => null, eval: async () => 0 },
  namedExports: { redis: { set: async () => null, eval: async () => 0 } },
});

const { runWithDbLeaseLock } = await import('../src/services/cron.service.js');

const reset = (claim) => {
  state.claim = claim;
  state.jobCalls = 0;
  state.releases = 0;
  state.claimWhere = null;
  state.claimData = null;
};

test('the database lease runs the job outside a transaction and releases it', async () => {
  reset(1);

  const ran = await runWithDbLeaseLock('subscriptions', 60_000, async () => {
    state.jobCalls += 1;
  });

  assert.equal(ran, true);
  assert.equal(state.jobCalls, 1);
  assert.equal(state.releases, 1);
  assert.ok(state.claimWhere.OR[1].lockedUntil.lt instanceof Date, 'expired leases are stealable');
  assert.match(state.claimData.owner, /^[0-9a-f-]{36}$/i);
  assert.ok(state.claimData.lockedUntil instanceof Date);
});

test('a lease held by another replica skips the job', async () => {
  reset(0);

  const ran = await runWithDbLeaseLock('subscriptions', 60_000, async () => {
    state.jobCalls += 1;
  });

  assert.equal(ran, false);
  assert.equal(state.jobCalls, 0);
  assert.equal(state.releases, 0);
});

test('the lease is released when the job throws', async () => {
  reset(1);

  await assert.rejects(
    () => runWithDbLeaseLock('subscriptions', 60_000, async () => {
      throw new Error('job failed');
    }),
    /job failed/,
  );

  assert.equal(state.releases, 1);
});