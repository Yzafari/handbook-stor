import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isWithinTrial, getPurchaseAccess } from '../src/modules/market/market.access.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const now = new Date('2026-12-08T00:00:00.000Z');
const daysAgo = (days) => new Date(now.getTime() - days * DAY_MS);

describe('isWithinTrial', () => {
  it('returns true when created 3 days ago with a 7 day trial', () => {
    assert.equal(isWithinTrial(daysAgo(3), 7, now), true);
  });

  it('returns false when created exactly 7 days ago (trial end is exclusive)', () => {
    assert.equal(isWithinTrial(daysAgo(7), 7, now), false);
  });

  it('returns false for invalid trialDays values', () => {
    const createdAt = daysAgo(3);
    assert.equal(isWithinTrial(createdAt, 0, now), false);
    assert.equal(isWithinTrial(createdAt, -1, now), false);
    assert.equal(isWithinTrial(createdAt, 2.5, now), false);
    assert.equal(isWithinTrial(createdAt, 'abc', now), false);
  });
});

describe('getPurchaseAccess', () => {
  it('returns SUBSCRIPTION when there is an active subscription, even if the trial is over', () => {
    const access = getPurchaseAccess({
      activeSubscription: { id: 'sub_1' },
      createdAt: daysAgo(30),
      trialDays: 7,
      now,
    });
    assert.deepEqual(access, { allowed: true, reason: 'SUBSCRIPTION' });
  });
});
