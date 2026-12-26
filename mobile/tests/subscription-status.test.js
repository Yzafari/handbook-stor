import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clockOffsetFromStatus,
  effectiveSubscriptionStatus,
  isSubscriptionExpired,
  statusDaysRemaining,
  subscriptionCountdownLabel,
  subscriptionExpiredText,
  trialBadgeLabel,
} from '../src/features/subscription/subscriptionPlans.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const SERVER_NOW = Date.parse('2026-12-26T10:00:00.000Z');

test('trial status shows the trial badge only for trial', () => {
  assert.equal(trialBadgeLabel('trial'), 'نسخه آزمایشی');
  assert.equal(trialBadgeLabel('active'), null);
  assert.equal(trialBadgeLabel('expired'), null);
});

test('countdown text appears for 1..10 remaining days and hides above 10', () => {
  for (let day = 1; day <= 10; day += 1) {
    assert.equal(
      subscriptionCountdownLabel('expiring', day),
      `${String(day).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)])} روز مانده به پایان اشتراک`,
    );
  }
  assert.equal(subscriptionCountdownLabel('active', 11), null);
  assert.equal(subscriptionCountdownLabel('expired', 3), null);
  assert.equal(subscriptionCountdownLabel('trial', 7), '۷ روز مانده به پایان اشتراک');
});

test('expired status yields the expired message and isExpired handles none', () => {
  assert.equal(subscriptionExpiredText('expired'), 'اشتراک منقضی شده است');
  assert.equal(subscriptionExpiredText('trial'), null);
  assert.equal(isSubscriptionExpired('none'), true);
  assert.equal(isSubscriptionExpired('trial'), false);
});

test('days remaining uses the server clock, not the device clock', () => {
  const data = { status: 'trial', expiresAt: new Date(SERVER_NOW + 7 * DAY_MS).toISOString(), serverTime: new Date(SERVER_NOW).toISOString(), daysRemaining: 7 };
  // Device clock is wrong by +5 days; the offset cancels it out.
  const localReceivedAt = SERVER_NOW + 5 * DAY_MS;
  const offset = clockOffsetFromStatus(data, localReceivedAt);
  assert.equal(offset, 5 * DAY_MS);
  assert.equal(statusDaysRemaining(data, localReceivedAt, offset), 7);
  // Time passes normally from the fetch point; the day count decreases.
  assert.equal(statusDaysRemaining(data, localReceivedAt + DAY_MS, offset), 6);
});

test('status flips to expired after the server expiry passes', () => {
  const expiresAt = SERVER_NOW + DAY_MS;
  const data = { status: 'trial', expiresAt: new Date(expiresAt).toISOString(), serverTime: new Date(SERVER_NOW).toISOString() };
  assert.equal(effectiveSubscriptionStatus(data, SERVER_NOW, 0), 'trial');
  assert.equal(effectiveSubscriptionStatus(data, expiresAt + 1000, 0), 'expired');
  assert.equal(statusDaysRemaining(data, expiresAt + 1000, 0), 0);
});
