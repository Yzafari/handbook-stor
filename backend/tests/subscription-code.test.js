import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/config/database.js';
import {
  activateSubscription,
  formatSubscriptionCode,
  generateSubscriptionCode,
  toPublicSubscription,
} from '../src/services/subscription.service.js';
import {
  checkSubscriptionCode,
  grantGiftSubscription,
  updateSubscriptionCode,
} from '../src/services/admin.service.js';
import { getTehranJalaliDayKey } from '../src/utils/jalali.js';
import { getMyPurchaseAccess } from '../src/modules/market/market.orders.service.js';
import { updateMarketSetting } from '../src/modules/market/market.settings.service.js';

let dbReady = false;
let planId = null;
const createdUserIds = [];
const createdSubIds = [];
const createdCodes = new Set();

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

async function makeUser(tag) {
  const email = `${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  const user = await prisma.user.create({
    data: { email, password: 'not-a-real-hash', name: tag },
    select: { id: true },
  });
  createdUserIds.push(user.id);
  return user.id;
}

describe('subscription code format', () => {
  it('uses Asia/Tehran Jalali date as the 8-digit prefix', () => {
    // 2026-12-14 10:00 UTC is 1405/09/23 in Tehran.
    assert.equal(getTehranJalaliDayKey(new Date('2026-12-14T10:00:00Z')), '14050923');
    // 2026-12-14 20:30 UTC is already 1405/09/24 00:00 in Tehran (UTC+3:30).
    assert.equal(getTehranJalaliDayKey(new Date('2026-12-14T20:30:00Z')), '14050924');
  });

  it('joins the date and sequence number without extra characters', () => {
    assert.equal(formatSubscriptionCode('14050923', 1), '140509231');
    assert.equal(formatSubscriptionCode('14050923', 2), '140509232');
    assert.equal(formatSubscriptionCode('14050923', 10), '1405092310');
  });

  it('exposes the code and separate startDate/expiresAt', () => {
    const start = new Date('2026-12-14T10:00:00Z');
    const end = new Date('2027-01-13T10:00:00Z');
    const pub = toPublicSubscription({
      id: 'sub-1',
      subscriptionCode: '140509231',
      status: 'ACTIVE',
      startDate: start,
      endDate: end,
      expiresAt: end,
    });
    assert.equal(pub.subscriptionCode, '140509231');
    assert.equal(pub.startDate.toISOString(), start.toISOString());
    assert.equal(pub.expiresAt.toISOString(), end.toISOString());
  });
});

describe('subscription code generation', () => {
  it('gives each subscription in one day the next sequence number', async (t) => {
    if (!dbReady || !planId) return t.skip('database not available');

    const userIds = await Promise.all(
      Array.from({ length: 12 }, (_, index) => makeUser(`concurrent-${index}`)),
    );

    const subs = await Promise.all(
      userIds.map((userId) => activateSubscription(prisma, {
        userId,
        planId,
        durationDays: 30,
      })),
    );
    createdSubIds.push(...subs.map((sub) => sub.id));

    const todayKey = getTehranJalaliDayKey(new Date());
    const codes = subs.map((sub) => sub.subscriptionCode);
    assert.equal(new Set(codes).size, codes.length, 'all concurrent codes are unique');

    for (const sub of subs) {
      assert.match(sub.subscriptionCode, /^\d{9,}$/);
      assert.ok(sub.subscriptionCode.startsWith(todayKey), `code ${sub.subscriptionCode} starts with ${todayKey}`);
      assert.ok(sub.expiresAt instanceof Date, 'expiresAt is stored');
      assert.equal(sub.expiresAt.getTime(), sub.endDate.getTime(), 'expiresAt matches endDate');
    }

    const sequences = codes.map((code) => Number(code.slice(todayKey.length))).sort((a, b) => a - b);
    for (let i = 1; i < sequences.length; i += 1) {
      assert.equal(sequences[i], sequences[i - 1] + 1, 'sequence numbers are consecutive');
    }
  });

  it('a second call on the same day increments the stored counter', async (t) => {
    if (!dbReady) return t.skip('database not available');
    const first = await generateSubscriptionCode(prisma);
    const second = await generateSubscriptionCode(prisma);
    assert.notEqual(first, second);
    assert.equal(Number(second.slice(8)), Number(first.slice(8)) + 1);
  });
});

describe('trial setting affects purchase access', () => {
  it('a change to trial.days in MarketSetting changes access for a new user', async (t) => {
    if (!dbReady) return t.skip('database not available');
    const previous = await prisma.marketSetting.findUnique({ where: { key: 'trial.days' } });
    const userId = await makeUser('trial-setting');
    const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
    await prisma.user.update({ where: { id: userId }, data: { createdAt: threeDaysAgo } });

    try {
      await updateMarketSetting('trial.days', 0, userId);
      assert.deepEqual(await getMyPurchaseAccess({ id: userId }), { allowed: false, reason: 'NONE' });

      await updateMarketSetting('trial.days', 5, userId);
      assert.deepEqual(await getMyPurchaseAccess({ id: userId }), { allowed: true, reason: 'TRIAL' });
    } finally {
      if (previous) {
        await prisma.marketSetting.update({ where: { key: 'trial.days' }, data: { value: previous.value } });
      } else {
        await prisma.marketSetting.deleteMany({ where: { key: 'trial.days' } });
      }
    }
  });
});

describe('manual subscription code change', () => {
  it('changes only the code, keeps expiry, and audits old and new code', async (t) => {
    if (!dbReady || !planId) return t.skip('database not available');

    const userId = await makeUser('code-change');
    const sub = await activateSubscription(prisma, { userId, planId, durationDays: 30 });
    createdSubIds.push(sub.id);

    const before = await prisma.subscription.findUnique({ where: { id: sub.id } });
    const newCode = `8${Date.now().toString().slice(-9)}${Math.floor(Math.random() * 10)}`;

    const availability = await checkSubscriptionCode({ code: newCode });
    assert.equal(availability.available, true);

    createdCodes.add(newCode);
    const updated = await updateSubscriptionCode({
      id: sub.id,
      body: { subscriptionCode: newCode },
      actor: { id: userId, role: 'SUPER_ADMIN' },
    });

    assert.equal(updated.subscriptionCode, newCode);
    assert.equal(updated.startDate.toISOString(), before.startDate.toISOString());
    assert.equal(updated.expiresAt.toISOString(), before.expiresAt.toISOString());
    assert.equal(updated.expiresAt.toISOString(), before.endDate.toISOString());

    const checkNow = await checkSubscriptionCode({ code: newCode });
    assert.equal(checkNow.available, false);

    const log = await prisma.adminLog.findFirst({
      where: { adminId: userId, action: 'ADMIN_SUBSCRIPTION_CODE_CHANGED' },
      orderBy: { createdAt: 'desc' },
    });
    assert.ok(log, 'audit log was written');
    const details = JSON.parse(log.details);
    assert.equal(details.entity, 'Subscription');
    assert.equal(details.entityId, sub.id);
    assert.equal(details.metadata.previousCode, before.subscriptionCode);
    assert.equal(details.metadata.newCode, newCode);
  });

  it('rejects a manual code that another subscription already uses', async (t) => {
    if (!dbReady || !planId) return t.skip('database not available');

    const userA = await makeUser('dup-a');
    const userB = await makeUser('dup-b');
    const subA = await activateSubscription(prisma, { userId: userA, planId, durationDays: 30 });
    const subB = await activateSubscription(prisma, { userId: userB, planId, durationDays: 30 });
    createdSubIds.push(subA.id, subB.id);
    createdCodes.add(subA.subscriptionCode);
    createdCodes.add(subB.subscriptionCode);

    await assert.rejects(
      () => updateSubscriptionCode({
        id: subA.id,
        body: { subscriptionCode: subB.subscriptionCode },
        actor: { id: userA, role: 'SUPER_ADMIN' },
      }),
      (error) => error.code === 'DUPLICATE_SUBSCRIPTION_CODE' && error.status === 409,
    );

    const unchanged = await prisma.subscription.findUnique({ where: { id: subA.id } });
    assert.equal(unchanged.subscriptionCode, subA.subscriptionCode);
  });

  it('keeps a code released by a manual change in history and rejects reuse', async (t) => {
    if (!dbReady || !planId) return t.skip('database not available');

    const userA = await makeUser('released-a');
    const userB = await makeUser('released-b');
    const subA = await activateSubscription(prisma, { userId: userA, planId, durationDays: 30 });
    const subB = await activateSubscription(prisma, { userId: userB, planId, durationDays: 30 });
    createdSubIds.push(subA.id, subB.id);
    const oldCode = subA.subscriptionCode;
    createdCodes.add(oldCode);
    createdCodes.add(subB.subscriptionCode);

    const newCode = `7${Date.now().toString().slice(-9)}${Math.floor(Math.random() * 10)}`;
    createdCodes.add(newCode);
    await updateSubscriptionCode({
      id: subA.id,
      body: { subscriptionCode: newCode },
      actor: { id: userA, role: 'SUPER_ADMIN' },
    });

    const releasedRow = await prisma.subscriptionCodeHistory.findUnique({ where: { code: oldCode } });
    assert.ok(releasedRow, 'released code stays in history');
    assert.equal(releasedRow.subscriptionId, null, 'released code has no current holder');

    const check = await checkSubscriptionCode({ code: oldCode });
    assert.equal(check.available, false, 'released code is not available again');
    const checkSame = await checkSubscriptionCode({ code: oldCode, excludeId: subA.id });
    assert.equal(checkSame.available, false, 'released code is not available to the same subscription either');

    await assert.rejects(
      () => updateSubscriptionCode({
        id: subB.id,
        body: { subscriptionCode: oldCode },
        actor: { id: userA, role: 'SUPER_ADMIN' },
      }),
      (error) => error.code === 'DUPLICATE_SUBSCRIPTION_CODE' && error.status === 409,
    );
    const unchanged = await prisma.subscription.findUnique({ where: { id: subB.id } });
    assert.equal(unchanged.subscriptionCode, subB.subscriptionCode);
  });

  it('keeps a deleted subscription code in history and rejects reuse', async (t) => {
    if (!dbReady || !planId) return t.skip('database not available');

    const userA = await makeUser('deleted-a');
    const userB = await makeUser('deleted-b');
    const subA = await activateSubscription(prisma, { userId: userA, planId, durationDays: 30 });
    const subB = await activateSubscription(prisma, { userId: userB, planId, durationDays: 30 });
    createdSubIds.push(subA.id, subB.id);
    const deletedCode = subA.subscriptionCode;
    createdCodes.add(deletedCode);
    createdCodes.add(subB.subscriptionCode);

    await prisma.subscription.delete({ where: { id: subA.id } });

    const historyRow = await prisma.subscriptionCodeHistory.findUnique({ where: { code: deletedCode } });
    assert.ok(historyRow, 'deleted subscription code stays in history');
    assert.equal(historyRow.subscriptionId, null);

    const check = await checkSubscriptionCode({ code: deletedCode });
    assert.equal(check.available, false, 'deleted code is not available again');

    await assert.rejects(
      () => updateSubscriptionCode({
        id: subB.id,
        body: { subscriptionCode: deletedCode },
        actor: { id: userA, role: 'SUPER_ADMIN' },
      }),
      (error) => error.code === 'DUPLICATE_SUBSCRIPTION_CODE' && error.status === 409,
    );
  });

  it('auto-generation skips a candidate code that already exists in history', async (t) => {
    if (!dbReady) return t.skip('database not available');

    const now = new Date();
    const dayKey = getTehranJalaliDayKey(now);
    const counter = await prisma.subscriptionCodeCounter.findUnique({ where: { dayKey } });
    const nextSequence = (counter?.lastNumber ?? 0) + 1;
    const blockedCode = formatSubscriptionCode(dayKey, nextSequence);
    createdCodes.add(blockedCode);

    await prisma.$executeRaw`
      INSERT INTO "SubscriptionCodeHistory" ("code", "issuedAt")
      VALUES (${blockedCode}, NOW())
      ON CONFLICT ("code") DO NOTHING
    `;

    const generated = await generateSubscriptionCode(prisma, now);
    createdCodes.add(generated);

    assert.notEqual(generated, blockedCode, 'generator skips the history code');
    assert.equal(generated, formatSubscriptionCode(dayKey, nextSequence + 1));
    const generatedRow = await prisma.subscriptionCodeHistory.findUnique({ where: { code: generated } });
    assert.ok(generatedRow, 'generated code is registered in history');
  });

  it('SUPER_ADMIN can activate a gift subscription without a payment', async (t) => {
    if (!dbReady || !planId) return t.skip('database not available');
    const userId = await makeUser('gift');
    const paymentsBefore = await prisma.payment.count({ where: { userId } });

    const subscription = await grantGiftSubscription({
      body: { userId, planId, durationDays: 14 },
      actor: { id: userId, role: 'SUPER_ADMIN' },
    });
    createdSubIds.push(subscription.id);

    assert.equal(subscription.status, 'ACTIVE');
    assert.ok(subscription.subscriptionCode);
    assert.ok(subscription.expiresAt);
    assert.equal(await prisma.payment.count({ where: { userId } }), paymentsBefore, 'no payment record is created');

    const log = await prisma.adminLog.findFirst({
      where: { adminId: userId, action: 'ADMIN_GIFT_SUBSCRIPTION_GRANTED' },
    });
    assert.ok(log, 'gift action is audited');
  });

  it('only SUPER_ADMIN can change the code', async (t) => {
    if (!dbReady || !planId) return t.skip('database not available');
    const userId = await makeUser('code-role');
    const sub = await activateSubscription(prisma, { userId, planId, durationDays: 30 });
    createdSubIds.push(sub.id);

    await assert.rejects(
      () => updateSubscriptionCode({
        id: sub.id,
        body: { subscriptionCode: '123456789' },
        actor: { id: userId, role: 'ADMIN' },
      }),
      (error) => error.status === 403,
    );
  });
});
