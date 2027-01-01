import test from 'node:test';
import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';

import * as campaignService from '../src/services/notification-campaign.service.js';

const prisma = new PrismaClient({ log: ['error'] });

const suffix = Date.now().toString();
const adminId = `test-admin-${suffix}`;
const regularId = `test-user-${suffix}`;
const managerId = `test-manager-${suffix}`;
const excludedId = `test-excluded-${suffix}`;
const kermanshahUserId = `test-kerm-${suffix}`;

let campaignId = null;

test.before(async () => {
  await prisma.$connect();
  await prisma.user.create({
    data: { id: adminId, password: 'x', name: 'Test Admin', role: 'SUPER_ADMIN', isActive: true },
  });
  await prisma.user.create({
    data: { id: regularId, password: 'x', name: 'Regular User', role: 'USER', isActive: true, province: 'KERMANSHAH', jobRole: 'SIMBAN' },
  });
  await prisma.user.create({
    data: { id: managerId, password: 'x', name: 'Manager User', role: 'USER', isActive: true, province: 'KURDISTAN', jobRole: 'ELECTRICITY_MANAGER' },
  });
  await prisma.user.create({
    data: { id: excludedId, password: 'x', name: 'Excluded User', role: 'USER', isActive: true, province: 'KURDISTAN', jobRole: 'SIMBAN' },
  });
  await prisma.user.create({
    data: { id: kermanshahUserId, password: 'x', name: 'Kermanshah User', role: 'USER', isActive: true, province: 'KERMANSHAH', jobRole: 'SIMBAN' },
  });
});

test('RBAC: regular user cannot resolve campaign scope', async () => {
  await assert.rejects(
    () => campaignService.resolveActorScope(regularId),
    (error) => error?.statusCode === 403 || error?.status === 403
  );
});

test('preview matching: Kermanshah only', async () => {
  const actor = { id: adminId };
  const result = await campaignService.previewAudience(actor, {
    mode: 'FILTER',
    provinces: ['KERMANSHAH'],
    jobRoles: [],
    excludeProvinces: [],
    excludeJobRoles: [],
    userIds: [],
  });
  assert.equal(result.matchedCount, 2);
});

test('preview matching: Kurdistan manager excluding simban', async () => {
  const actor = { id: adminId };
  const result = await campaignService.previewAudience(actor, {
    mode: 'FILTER',
    provinces: ['KURDISTAN'],
    jobRoles: ['ELECTRICITY_MANAGER'],
    excludeProvinces: [],
    excludeJobRoles: ['SIMBAN'],
    userIds: [],
  });
  assert.equal(result.matchedCount, 1);
});

test('send fan-out creates notifications only for matched users', async () => {
  const actor = { id: adminId, role: 'SUPER_ADMIN' };
  const campaign = await campaignService.createCampaign({
    actor,
    body: {
      title: 'Test targeted',
      body: 'Hello',
      type: 'TARGETED_ALERT',
      priority: 'WARNING',
      audience: {
        mode: 'FILTER',
        provinces: ['KURDISTAN'],
        jobRoles: ['ELECTRICITY_MANAGER'],
        excludeProvinces: [],
        excludeJobRoles: ['SIMBAN'],
        userIds: [],
      },
    },
  });
  campaignId = campaign.id;
  await campaignService.sendNowCampaign({ actor, id: campaign.id });
  await campaignService.processDueCampaigns();
  const notifications = await prisma.notification.findMany({ where: { campaignId: campaign.id } });
  const userIds = notifications.map((n) => n.userId).sort();
  assert.deepEqual(userIds, [managerId].sort());
  assert.equal(notifications[0].type, 'TARGETED_ALERT');
  assert.equal(notifications[0].priority, 'WARNING');
});

test.after(async () => {
  if (campaignId) {
    await prisma.notification.deleteMany({ where: { campaignId } });
    await prisma.notificationCampaign.deleteMany({ where: { id: campaignId } });
  }
  await prisma.user.deleteMany({ where: { id: { in: [adminId, regularId, managerId, excludedId, kermanshahUserId] } } });
  await prisma.$disconnect();
});
