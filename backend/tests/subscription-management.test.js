import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/config/database.js';
import {
  activateSubscription,
  getActiveSubscription,
  getExpiryReminderWindow,
  buildExpiryReminderDedupeKey,
  sendExpiryReminders,
  expireDueSubscriptions,
  toPublicSubscription,
} from '../src/services/subscription.service.js';
import {
  activatePaidSubscription,
  cancelSubscriptionAdmin,
  extendSubscription,
  getSubscriptionDetail,
  grantGiftSubscription,
  listSubscriptions,
  resumeSubscription,
  suspendSubscription,
  updateSubscriptionDates,
} from '../src/services/admin.service.js';
import { evaluateFeatureAccess, getMyFeatureAccess, hasFeature } from '../src/services/feature-access.service.js';
import { FEATURES } from '../src/config/plan-features.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

let dbReady = false;
let planId = null;
const createdUserIds = [];
const createdSubIds = [];
const createdPaymentIds = [];
const createdPlanIds = [];
const createdCodes = new Set();

async function makeUser(tag, extra = {}) {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const user = await prisma.user.create({
    data: {
      email: `${tag}-${suffix}@example.com`,
      password: 'not-a-real-hash',
      name: tag,
      ...extra,
    },
    select: { id: true },
  });
  createdUserIds.push(user.id);
  return user.id;
}

async function makePlan(features = []) {
  const plan = await prisma.plan.create({
    data: {
      name: `plan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      price: 100000,
      durationDays: 30,
      features,
      isActive: true,
    },
    select: { id: true },
  });
  createdPlanIds.push(plan.id);
  return plan.id;
}

before(async () => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    const plan = await prisma.plan.findFirst({ select: { id: true } });
    planId = plan?.id ?? null;
    dbReady = true;
  } catch {
    dbReady = false;
  }
});

after(async () => {
  if (dbReady) {
    try {
      if (createdSubIds.length) {
        const subs = await prisma.subscription.findMany({
          where: { id: { in: createdSubIds } },
          select: { subscriptionCode: true },
        });
        const codes = new Set(createdCodes);
        for (const sub of subs) if (sub.subscriptionCode) codes.add(sub.subscriptionCode);
        await prisma.subscriptionCodeHistory.deleteMany({
          where: {
            OR: [
              { subscriptionId: { in: createdSubIds } },
              ...(codes.size ? [{ code: { in: [...codes] } }] : []),
            ],
          },
        });
        await prisma.subscription.deleteMany({ where: { id: { in: createdSubIds } } });
      } else if (createdCodes.size) {
        await prisma.subscriptionCodeHistory.deleteMany({ where: { code: { in: [...createdCodes] } } });
      }
      if (createdPaymentIds.length) {
        await prisma.payment.deleteMany({ where: { id: { in: createdPaymentIds } } });
      }
      if (createdPlanIds.length) {
        await prisma.plan.deleteMany({ where: { id: { in: createdPlanIds } } });
      }
      if (createdUserIds.length) {
        await prisma.adminLog.deleteMany({ where: { adminId: { in: createdUserIds } } });
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
    } catch {
      // cleanup is best-effort
    }
  }
  await prisma.$disconnect();
});

describe('expiry reminder windows (expiresAt only, Asia/Tehran)', () => {
  // 2026-12-17 08:00 UTC = 11:30 Asia/Tehran.
  const now = new Date('2026-12-17T08:00:00Z');

  it('selects 7, 3, 1 and 0 day windows on Tehran calendar boundaries', () => {
    assert.equal(getExpiryReminderWindow(new Date('2026-12-17T18:00:00Z'), now), 0, 'same Tehran day');
    assert.equal(getExpiryReminderWindow(new Date('2026-12-18T08:00:00Z'), now), 1, '1 day left');
    assert.equal(getExpiryReminderWindow(new Date('2026-12-20T08:00:00Z'), now), 3, '3 days left');
    assert.equal(getExpiryReminderWindow(new Date('2026-12-24T08:00:00Z'), now), 7, '7 days left');
    assert.equal(getExpiryReminderWindow(new Date('2026-12-25T08:00:00Z'), now), null, '8 days left');
    assert.equal(getExpiryReminderWindow(new Date('2026-12-16T08:00:00Z'), now), null, 'past expiry');
  });

  it('uses Tehran date, not UTC date, around midnight', () => {
    // 2026-12-17 20:45 UTC is 2026-12-18 00:15 in Tehran, so 1 day before 19th.
    const base = new Date('2026-12-17T20:45:00Z');
    const expiry = new Date('2026-12-18T20:30:00Z'); // 2026-12-19 00:00 Tehran
    assert.equal(getExpiryReminderWindow(expiry, base), 1);
  });

  it('includes expiry timestamp in the dedupe key so renewal gets new keys', () => {
    const a = buildExpiryReminderDedupeKey('sub-1', new Date('2026-12-24T08:00:00Z'), 7);
    const b = buildExpiryReminderDedupeKey('sub-1', new Date('2026-12-27T08:00:00Z'), 7);
    assert.notEqual(a, b);
  });
});

describe('expiry reminders lifecycle', () => {
  it('sends once per window, ignores the code date, and creates fresh keys after renewal', async (t) => {
    if (!dbReady || !planId) return t.skip('database not available');

    const userId = await makeUser('reminder-user');
    const now = new Date('2026-12-17T08:00:00Z');
    // Code intentionally starts with an unrelated past date; reminders must use expiresAt.
    const sub = await activateSubscription(prisma, {
      userId,
      planId,
      durationDays: 7,
      now,
    });
    createdSubIds.push(sub.id);
    await prisma.subscription.update({
      where: { id: sub.id },
      data: { subscriptionCode: `99${Date.now().toString().slice(-7)}` },
    });
    createdCodes.add((await prisma.subscription.findUnique({ where: { id: sub.id } })).subscriptionCode);

    const first = await sendExpiryReminders({ now });
    assert.ok(first >= 1);

    const afterFirst = await prisma.notification.findMany({
      where: { subscriptionId: sub.id, type: 'SUBSCRIPTION_EXPIRING' },
    });
    assert.equal(afterFirst.length, 1, 'one 7-day reminder');
    assert.match(afterFirst[0].body, /۷ روز دیگر/);

    const second = await sendExpiryReminders({ now });
    assert.equal(second, 0, 'no duplicate for the same subscription and window');
    const afterSecond = await prisma.notification.count({
      where: { subscriptionId: sub.id, type: 'SUBSCRIPTION_EXPIRING' },
    });
    assert.equal(afterSecond, 1);

    // Renewal changes expiresAt: a new window gets a new dedupe key.
    const renewedExpiry = new Date(now.getTime() + 3 * DAY_MS + HOUR_MS);
    await prisma.subscription.update({
      where: { id: sub.id },
      data: { expiresAt: renewedExpiry, endDate: renewedExpiry },
    });

    const afterRenewal = await sendExpiryReminders({ now });
    assert.ok(afterRenewal >= 1);
    const allAfterRenewal = await prisma.notification.findMany({
      where: { subscriptionId: sub.id, type: 'SUBSCRIPTION_EXPIRING' },
      orderBy: { id: 'asc' },
    });
    assert.equal(allAfterRenewal.length, 2, 'renewal creates a new reminder while history is kept');
    assert.match(allAfterRenewal[1].body, /۳ روز دیگر/);

    const repeatAfterRenewal = await sendExpiryReminders({ now });
    assert.equal(repeatAfterRenewal, 0, 'the new window is also not repeated');
  });

  it('expires only when expiresAt has passed and records an expired notification', async (t) => {
    if (!dbReady || !planId) return t.skip('database not available');

    const userId = await makeUser('expire-user');
    const now = new Date();
    const sub = await activateSubscription(prisma, { userId, planId, durationDays: 1, now });
    createdSubIds.push(sub.id);
    const past = new Date(now.getTime() - HOUR_MS);
    await prisma.subscription.update({
      where: { id: sub.id },
      data: { expiresAt: past, endDate: new Date(now.getTime() + 5 * DAY_MS) },
    });

    await expireDueSubscriptions(now);
    const stored = await prisma.subscription.findUnique({ where: { id: sub.id } });
    assert.equal(stored.status, 'EXPIRED', 'expiresAt overrides a later endDate');

    const expiredNotice = await prisma.notification.findFirst({
      where: { subscriptionId: sub.id, type: 'SUBSCRIPTION_EXPIRED' },
    });
    assert.ok(expiredNotice, 'expired notification is stored in history');
  });
});

describe('admin subscription management', () => {
  it('extends an active subscription from its current expiry and audits the change', async (t) => {
    if (!dbReady || !planId) return t.skip('database not available');

    const adminId = await makeUser('extend-admin', { role: 'SUPER_ADMIN' });
    const userId = await makeUser('extend-user');
    const sub = await activateSubscription(prisma, { userId, planId, durationDays: 30 });
    createdSubIds.push(sub.id);

    const before = await prisma.subscription.findUnique({ where: { id: sub.id } });
    const extended = await extendSubscription({
      id: sub.id,
      body: { durationDays: 10 },
      actor: { id: adminId, role: 'SUPER_ADMIN' },
    });

    assert.equal(extended.expiresAt.getTime(), before.expiresAt.getTime() + 10 * DAY_MS);
    assert.equal(extended.endDate.getTime(), extended.expiresAt.getTime());
    assert.equal(extended.startDate.toISOString(), before.startDate.toISOString());

    const log = await prisma.adminLog.findFirst({
      where: { adminId, action: 'ADMIN_SUBSCRIPTION_EXTENDED' },
      orderBy: { createdAt: 'desc' },
    });
    assert.ok(log, 'extend is audited');
    assert.equal(JSON.parse(log.details).entityId, sub.id);
  });

  it('extends a gift subscription from its end and records type Gift without payment', async (t) => {
    if (!dbReady || !planId) return t.skip('database not available');

    const adminId = await makeUser('gift-admin', { role: 'SUPER_ADMIN' });
    const userId = await makeUser('gift-user');
    const paymentsBefore = await prisma.payment.count({ where: { userId } });

    const first = await grantGiftSubscription({
      body: { userId, planId, durationDays: 14 },
      actor: { id: adminId, role: 'SUPER_ADMIN' },
    });
    createdSubIds.push(first.id);
    assert.equal(first.source, 'GIFT');
    assert.equal(first.isGift, true);
    assert.equal(await prisma.payment.count({ where: { userId } }), paymentsBefore, 'no payment row');

    const second = await grantGiftSubscription({
      body: { userId, planId, durationDays: 7 },
      actor: { id: adminId, role: 'SUPER_ADMIN' },
    });
    assert.equal(second.expiresAt.getTime(), first.expiresAt.getTime() + 7 * DAY_MS);
    assert.equal(second.isGift, true);

    const log = await prisma.adminLog.findFirst({
      where: { adminId, action: 'ADMIN_GIFT_SUBSCRIPTION_GRANTED' },
      orderBy: { createdAt: 'desc' },
    });
    assert.equal(JSON.parse(log.details).metadata.type, 'GIFT');
  });

  it('changes start and end dates with validation, suspend/resume, and cancel', async (t) => {
    if (!dbReady || !planId) return t.skip('database not available');

    const adminId = await makeUser('state-admin', { role: 'SUPER_ADMIN' });
    const userId = await makeUser('state-user');
    const sub = await activateSubscription(prisma, { userId, planId, durationDays: 30 });
    createdSubIds.push(sub.id);

    const start = new Date(Date.now() - DAY_MS);
    const expiry = new Date(Date.now() + 10 * DAY_MS);
    const updated = await updateSubscriptionDates({
      id: sub.id,
      body: { startDate: start, expiresAt: expiry },
      actor: { id: adminId, role: 'SUPER_ADMIN' },
    });
    assert.equal(updated.startDate.toISOString(), start.toISOString());
    assert.equal(updated.expiresAt.toISOString(), expiry.toISOString());
    assert.equal(updated.endDate.toISOString(), expiry.toISOString());

    await assert.rejects(
      () => updateSubscriptionDates({
        id: sub.id,
        body: { startDate: expiry, expiresAt: start },
        actor: { id: adminId, role: 'SUPER_ADMIN' },
      }),
      (error) => error.status === 400,
    );

    const suspended = await suspendSubscription({ id: sub.id, actor: { id: adminId, role: 'SUPER_ADMIN' } });
    assert.equal(suspended.status, 'SUSPENDED');
    assert.equal(await getActiveSubscription(userId), null, 'suspended subscription gives no access');

    const resumed = await resumeSubscription({ id: sub.id, actor: { id: adminId, role: 'SUPER_ADMIN' } });
    assert.equal(resumed.status, 'ACTIVE');
    assert.ok(await getActiveSubscription(userId));

    const canceled = await cancelSubscriptionAdmin({ id: sub.id, body: { reason: 'test' }, actor: { id: adminId, role: 'SUPER_ADMIN' } });
    assert.equal(canceled.status, 'CANCELED');
    assert.equal(await getActiveSubscription(userId), null, 'canceled subscription gives no access');

    const actions = await prisma.adminLog.findMany({ where: { adminId }, select: { action: true } });
    const names = actions.map((row) => row.action);
    assert.ok(names.includes('ADMIN_SUBSCRIPTION_DATES_CHANGED'));
    assert.ok(names.includes('ADMIN_SUBSCRIPTION_SUSPENDED'));
    assert.ok(names.includes('ADMIN_SUBSCRIPTION_RESUMED'));
    assert.ok(names.includes('ADMIN_SUBSCRIPTION_CANCELED'));
  });

  it('activates a purchase only from a verified successful payment', async (t) => {
    if (!dbReady || !planId) return t.skip('database not available');

    const adminId = await makeUser('pay-admin', { role: 'SUPER_ADMIN' });
    const userId = await makeUser('pay-user');

    const pending = await prisma.payment.create({
      data: { userId, planId, amount: 100000, amountToman: 100000, durationDays: 30, status: 'PENDING' },
    });
    createdPaymentIds.push(pending.id);
    await assert.rejects(
      () => activatePaidSubscription({ body: { paymentId: pending.id }, actor: { id: adminId, role: 'SUPER_ADMIN' } }),
      (error) => error.code === 'PAYMENT_NOT_VERIFIED' && error.status === 409,
    );

    const unverified = await prisma.payment.create({
      data: { userId, planId, amount: 100000, amountToman: 100000, durationDays: 30, status: 'SUCCESS' },
    });
    createdPaymentIds.push(unverified.id);
    await assert.rejects(
      () => activatePaidSubscription({ body: { paymentId: unverified.id }, actor: { id: adminId, role: 'SUPER_ADMIN' } }),
      (error) => error.code === 'PAYMENT_NOT_VERIFIED',
    );

    const verified = await prisma.payment.create({
      data: {
        userId,
        planId,
        amount: 100000,
        amountToman: 100000,
        durationDays: 30,
        status: 'SUCCESS',
        verifiedAt: new Date(),
        refId: 'REF-1',
      },
    });
    createdPaymentIds.push(verified.id);

    await assert.rejects(
      () => activatePaidSubscription({ body: { paymentId: verified.id }, actor: { id: adminId, role: 'ADMIN' } }),
      (error) => error.status === 403,
    );

    const subscription = await activatePaidSubscription({
      body: { paymentId: verified.id },
      actor: { id: adminId, role: 'SUPER_ADMIN' },
    });
    createdSubIds.push(subscription.id);
    assert.equal(subscription.status, 'ACTIVE');
    assert.equal(subscription.isGift, false);

    const linked = await prisma.payment.findUnique({ where: { id: verified.id } });
    assert.equal(linked.subscriptionId, subscription.id);

    await assert.rejects(
      () => activatePaidSubscription({ body: { paymentId: verified.id }, actor: { id: adminId, role: 'SUPER_ADMIN' } }),
      (error) => error.code === 'PAYMENT_ALREADY_ACTIVATED',
    );
  });

  it('lists active/expired subscriptions and searches by phone and code; detail shows history and payments', async (t) => {
    if (!dbReady || !planId) return t.skip('database not available');

    const adminId = await makeUser('list-admin', { role: 'SUPER_ADMIN' });
    const phone = `0912${String(Date.now()).slice(-7)}`;
    const userId = await makeUser('list-user', { phoneNumber: phone });
    const activeSub = await activateSubscription(prisma, { userId, planId, durationDays: 30 });
    createdSubIds.push(activeSub.id);
    createdCodes.add(activeSub.subscriptionCode);

    const byPhone = await listSubscriptions({ search: phone });
    assert.ok(byPhone.items.some((item) => item.id === activeSub.id), 'search by phone finds subscription');
    assert.equal(byPhone.items.find((item) => item.id === activeSub.id).user.phoneNumber, phone);

    const byCode = await listSubscriptions({ search: activeSub.subscriptionCode });
    assert.ok(byCode.items.some((item) => item.id === activeSub.id), 'search by subscription code');

    const activeList = await listSubscriptions({ status: 'active', search: phone });
    assert.ok(activeList.items.some((item) => item.id === activeSub.id));

    await prisma.subscription.update({
      where: { id: activeSub.id },
      data: { expiresAt: new Date(Date.now() - DAY_MS), endDate: new Date(Date.now() - DAY_MS) },
    });
    const expiredList = await listSubscriptions({ status: 'expired', search: phone });
    assert.ok(expiredList.items.some((item) => item.id === activeSub.id));

    await extendSubscription({ id: activeSub.id, body: { durationDays: 5 }, actor: { id: adminId, role: 'SUPER_ADMIN' } });
    const detail = await getSubscriptionDetail(activeSub.id);
    assert.ok(detail.auditLogs.some((log) => log.action === 'ADMIN_SUBSCRIPTION_EXTENDED'));
    assert.ok(Array.isArray(detail.payments));
    assert.ok(Array.isArray(detail.eligiblePayments));
  });
});

describe('plan feature access policy', () => {
  it('locks features only when the plan declares an explicit list', () => {
    const plan = { features: [FEATURES.TECHNICAL_TOOLS] };
    const activeSub = { status: 'ACTIVE', expiresAt: new Date(Date.now() + DAY_MS), plan };

    const restricted = evaluateFeatureAccess({ user: { role: 'USER' }, subscription: activeSub });
    assert.equal(restricted.all, false);
    assert.deepEqual(restricted.features, [FEATURES.TECHNICAL_TOOLS]);

    const defaultOpen = evaluateFeatureAccess({
      user: { role: 'USER' },
      subscription: { status: 'ACTIVE', expiresAt: new Date(Date.now() + DAY_MS), plan: { features: [] } },
    });
    assert.equal(defaultOpen.all, true);
    assert.ok(defaultOpen.features.includes(FEATURES.PROJECTS));

    const noSubscription = evaluateFeatureAccess({ user: { role: 'USER' }, subscription: null });
    assert.equal(noSubscription.all, false, 'no active subscription locks all features');
    assert.equal(noSubscription.reason, 'NO_SUBSCRIPTION');

    const expired = evaluateFeatureAccess({
      user: { role: 'USER' },
      subscription: { status: 'ACTIVE', expiresAt: new Date(Date.now() - DAY_MS), plan },
    });
    assert.equal(expired.all, false, 'expired plan locks all features');
    assert.equal(expired.reason, 'NO_SUBSCRIPTION');
  });

  it('admins and super admins always have every feature', () => {
    const restrictedPlan = { features: [FEATURES.TECHNICAL_TOOLS] };
    const sub = { status: 'ACTIVE', expiresAt: new Date(Date.now() + DAY_MS), plan: restrictedPlan };
    for (const role of ['ADMIN', 'SUPER_ADMIN']) {
      const access = evaluateFeatureAccess({ user: { role }, subscription: sub });
      assert.equal(access.all, true);
      assert.equal(access.reason, 'ADMIN');
    }
  });

  it('enforces plan features on the server for a restricted user and gift subscription', async (t) => {
    if (!dbReady) return t.skip('database not available');
    const restrictedPlanId = await makePlan([FEATURES.TECHNICAL_TOOLS]);
    const adminId = await makeUser('feature-admin', { role: 'SUPER_ADMIN' });
    const userId = await makeUser('feature-user');

    const gift = await grantGiftSubscription({
      body: { userId, planId: restrictedPlanId, durationDays: 10 },
      actor: { id: adminId, role: 'SUPER_ADMIN' },
    });
    createdSubIds.push(gift.id);

    assert.equal(await hasFeature({ id: userId, role: 'USER' }, FEATURES.TECHNICAL_TOOLS), true);
    assert.equal(await hasFeature({ id: userId, role: 'USER' }, FEATURES.SAFETY), false);
    assert.equal(await hasFeature({ id: userId, role: 'ADMIN' }, FEATURES.SAFETY), true);

    const myAccess = await getMyFeatureAccess(userId);
    assert.equal(myAccess.subscription.isGift, true);
    assert.deepEqual(myAccess.features, [FEATURES.TECHNICAL_TOOLS]);
  });
});

describe('subscription public shape', () => {
  it('marks gift source and exposes expiresAt separately from the code', () => {
    const expiresAt = new Date('2027-01-13T10:00:00Z');
    const pub = toPublicSubscription({
      id: 'sub-gift',
      subscriptionCode: '140509231',
      status: 'ACTIVE',
      source: 'GIFT',
      startDate: new Date('2026-12-14T10:00:00Z'),
      endDate: expiresAt,
      expiresAt,
    });
    assert.equal(pub.isGift, true);
    assert.equal(pub.expiresAt.toISOString(), expiresAt.toISOString());
  });
});
