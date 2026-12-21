import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  extractSubscription,
  formatToman,
  isGiftSubscription,
  normalizePlans,
  planDurationLabel,
  shouldResetPaymentKey,
  subscriptionDaysLeft,
  subscriptionEnd,
  subscriptionPlanName,
  toPersianNumber,
} from '../src/features/subscription/subscriptionPlans.ts';

const SEED_PLANS = [
  { id: 'default-plan-3', name: 'اشتراک سالانه', description: 'دستیابی یک ساله', price: 900000, priceToman: 900000, durationDays: 365, features: [] },
  { id: 'default-plan-1', name: 'اشتراک ماهانه', description: 'دسترسی یک ماهه', price: 100000, priceToman: 100000, durationDays: 30, features: [] },
  { id: 'default-plan-2', name: 'اشتراک شش‌ماهه', description: 'دسترسی شش ماهه', price: 500000, priceToman: 500000, durationDays: 180, features: [] },
];

test('the three plans are ordered short to long with one, six and twelve month labels', () => {
  const plans = normalizePlans({ success: true, data: SEED_PLANS });

  assert.deepEqual(plans.map((plan) => plan.id), ['default-plan-1', 'default-plan-2', 'default-plan-3']);
  assert.deepEqual(plans.map((plan) => planDurationLabel(plan.durationDays)), ['یک‌ماهه', 'شش‌ماهه', 'یک‌ساله']);
  assert.deepEqual(plans.map((plan) => plan.priceToman), [100000, 500000, 900000]);
  assert.equal(plans[0].name, 'اشتراک ماهانه');
});

test('plan duration labels also cover the plain array and unknown durations', () => {
  assert.equal(planDurationLabel(30), 'یک‌ماهه');
  assert.equal(planDurationLabel(180), 'شش‌ماهه');
  assert.equal(planDurationLabel(365), 'یک‌ساله');
  assert.equal(planDurationLabel(90), '۹۰ روزه');
  assert.equal(planDurationLabel(0), 'نامشخص');

  const plans = normalizePlans([{ id: 'p1', price: 120000, durationDays: 90 }]);
  assert.equal(plans.length, 1);
  assert.equal(plans[0].priceToman, 120000);
  assert.equal(plans[0].name, 'اشتراک ۹۰ روزه');
});

test('malformed plan rows are dropped instead of breaking the list', () => {
  assert.deepEqual(normalizePlans(null), []);
  assert.deepEqual(normalizePlans('oops'), []);
  const plans = normalizePlans([
    null,
    { id: '', durationDays: 30 },
    { id: 'no-duration' },
    { id: 'negative', durationDays: -5 },
    { id: 'ok', priceToman: 1000, durationDays: 30, features: ['', 'ویژگی'] },
  ]);
  assert.deepEqual(plans.map((plan) => plan.id), ['ok']);
  assert.deepEqual(plans[0].features, ['ویژگی']);
});

test('prices use the same Toman format as the web version', () => {
  const price = formatToman(100000);
  assert.ok(price.endsWith(' تومان'));
  assert.match(price, /[۰-۹]/);
  assert.equal(formatToman(null), 'مبلغ نامشخص');
  assert.equal(formatToman('abc'), 'مبلغ نامشخص');
  assert.equal(toPersianNumber(30), '۳۰');
});

test('the active subscription envelope is read and its expiry and plan name are resolved', () => {
  const now = new Date('2026-12-21T00:00:00.000Z');
  const sub = extractSubscription({
    success: true,
    data: {
      subscription: {
        id: 'sub-1',
        status: 'ACTIVE',
        source: 'PURCHASE',
        expiresAt: '2026-12-31T00:00:00.000Z',
        plan: { name: 'اشتراک ماهانه' },
      },
    },
  });

  assert.equal(sub.id, 'sub-1');
  assert.equal(subscriptionPlanName(sub), 'اشتراک ماهانه');
  assert.equal(subscriptionEnd(sub).toISOString(), '2026-12-31T00:00:00.000Z');
  assert.equal(subscriptionDaysLeft(sub, now), 10);
  assert.equal(isGiftSubscription(sub), false);
  assert.equal(isGiftSubscription({ ...sub, source: 'GIFT' }), true);
  assert.equal(isGiftSubscription({ ...sub, isGift: true }), true);
});

test('no active subscription is reported as null', () => {
  assert.equal(extractSubscription({ success: true, data: { subscription: null } }), null);
  assert.equal(extractSubscription(null), null);
  assert.equal(subscriptionPlanName(null), 'طرح اشتراک');
});

test('the idempotency key is only dropped after a definitive 4xx rejection', () => {
  assert.equal(shouldResetPaymentKey(400), true);
  assert.equal(shouldResetPaymentKey(422), true);
  assert.equal(shouldResetPaymentKey(408), false);
  assert.equal(shouldResetPaymentKey(409), false);
  assert.equal(shouldResetPaymentKey(429), false);
  assert.equal(shouldResetPaymentKey(500), false);
  assert.equal(shouldResetPaymentKey(undefined), false);
});

test('the purchase flow matches the web checkout contract', async () => {
  const service = await readFile(new URL('../src/features/subscription/subscription.service.ts', import.meta.url), 'utf8');
  const screen = await readFile(new URL('../src/app/subscription.tsx', import.meta.url), 'utf8');
  const profile = await readFile(new URL('../src/app/profile.tsx', import.meta.url), 'utf8');

  assert.match(service, /api\.get\('\/plans'\)/);
  assert.match(service, /api\.get\('\/subscriptions\/me'\)/);
  assert.match(service, /api\.post\('\/payment\/request', input\)/);
  assert.match(service, /planId/);
  assert.match(service, /amountToman/);
  assert.match(service, /idempotencyKey/);

  assert.match(screen, /Linking\.openURL/);
  assert.match(screen, /router\.push\('\/login'\)/);
  assert.match(screen, /planDurationLabel\(plan\.durationDays\)/);
  assert.match(screen, /requestSubscriptionPayment/);

  assert.match(profile, /router\.push\('\/subscription'\)/);
});
