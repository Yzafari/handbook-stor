import prisma from '../config/database.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/response.util.js';
import { logEvent } from './audit.service.js';
import { deleteCachedJson } from './cache/redis-cache.js';
import { PROVINCE_VALUES } from '../config/provinces.js';
import { JOB_ROLE_VALUES } from '../config/job-roles.js';
import { getFcmStatus, sendFcmBatch } from './fcm.service.js';
import logger from '../utils/logger.util.js';

const MAX_ATTEMPTS = 3;
const RETRY_BASE_MS = 60_000;
const STALE_PROCESSING_MS = 15 * 60 * 1000;
const USER_BATCH_SIZE = 500;
const FCM_BATCH_SIZE = 500;
const MAX_CAMPAIGNS_PER_RUN = 20;

const safePage = (value, fallback) => Math.max(1, Number.isInteger(Number(value)) ? Number(value) : fallback);
const safeLimit = (value, fallback) => Math.min(100, safePage(value, fallback));
const paginationMeta = (page, limit, total) => ({ page, limit, total, totalPages: Math.ceil(total / limit) });

async function safeLog(payload) {
  try { await logEvent(payload); } catch { /* audit failure must not break the operation */ }
}

function normalizeAudienceInput(input = {}) {
  const mode = input.mode === 'USERS' ? 'USERS' : 'FILTER';
  const provinces = [...new Set((Array.isArray(input.provinces) ? input.provinces : []).filter((p) => PROVINCE_VALUES.includes(p)))];
  const jobRoles = [...new Set((Array.isArray(input.jobRoles) ? input.jobRoles : []).filter((r) => JOB_ROLE_VALUES.includes(r)))];
  const excludeProvinces = [...new Set((Array.isArray(input.excludeProvinces) ? input.excludeProvinces : []).filter((p) => PROVINCE_VALUES.includes(p)))];
  const excludeJobRoles = [...new Set((Array.isArray(input.excludeJobRoles) ? input.excludeJobRoles : []).filter((r) => JOB_ROLE_VALUES.includes(r)))];
  const userIds = [...new Set((Array.isArray(input.userIds) ? input.userIds : []).map((id) => String(id).trim()).filter(Boolean))];
  if (mode === 'USERS' && !userIds.length) {
    throw new AppError(400, 'VALIDATION_ERROR', 'برای هدف‌گیری کاربران مشخص، حداقل یک شناسه کاربر لازم است');
  }
  return { mode, provinces, jobRoles: mode === 'FILTER' ? jobRoles : [], userIds: mode === 'USERS' ? userIds : [], excludeProvinces, excludeJobRoles };
}

export async function resolveActorScope(actorId) {
  const actor = await prisma.user.findUnique({
    where: { id: actorId },
    select: { id: true, role: true, isActive: true, adminProvinces: true },
  });
  if (!actor || !actor.isActive || !['ADMIN', 'SUPER_ADMIN'].includes(actor.role)) {
    throw new AppError(403, 'FORBIDDEN', 'دسترسی به مدیریت اعلان مجاز نیست');
  }
  if (actor.role === 'SUPER_ADMIN') {
    return { actor, allProvinces: true, provinces: [...PROVINCE_VALUES] };
  }
  const provinces = [...new Set((actor.adminProvinces || []).filter((p) => PROVINCE_VALUES.includes(p)))];
  if (!provinces.length) {
    throw new AppError(403, 'NOTIFICATION_SCOPE_EMPTY', 'محدوده استانی برای این مدیر تعیین نشده است');
  }
  return { actor, allProvinces: false, provinces };
}

export async function getNotificationScope(actor) {
  const scope = await resolveActorScope(actor.id);
  return { role: scope.actor.role, allProvinces: scope.allProvinces, provinces: scope.provinces };
}

export async function setAdminNotificationScope({ userId, provinces = [], actor, req } = {}) {
  if (actor?.role !== 'SUPER_ADMIN') {
    throw new AppError(403, 'FORBIDDEN', 'تعیین محدوده اعلان فقط برای مدیر ارشد مجاز است');
  }
  const target = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true } });
  if (!target) throw new AppError(404, 'NOT_FOUND', 'کاربر یافت نشد');
  const normalized = [...new Set(provinces)];
  if (normalized.some((p) => !PROVINCE_VALUES.includes(p))) {
    throw new AppError(400, 'VALIDATION_ERROR', 'استان انتخاب‌شده معتبر نیست');
  }
  const updated = await prisma.user.update({
    where: { id: userId },
    data: { adminProvinces: normalized },
    select: { id: true, role: true, adminProvinces: true },
  });
  await deleteCachedJson(`auth:user:${userId}`);
  await safeLog({
    userId: actor.id,
    action: 'ADMIN_NOTIFICATION_SCOPE_UPDATED',
    entity: 'User',
    entityId: userId,
    req,
    metadata: { provinces: normalized },
  });
  return updated;
}

async function normalizeAudienceForActor(audienceInput, scope) {
  const audience = normalizeAudienceInput(audienceInput);
  if (scope.allProvinces) {
    if (audience.mode === 'USERS') {
      const users = await prisma.user.findMany({
        where: { id: { in: audience.userIds } },
        select: { id: true, isActive: true },
      });
      if (users.length !== audience.userIds.length || users.some((u) => !u.isActive)) {
        throw new AppError(400, 'INVALID_AUDIENCE_USERS', 'برخی کاربران انتخاب‌شده معتبر یا فعال نیستند');
      }
    }
    return audience;
  }

  if (audience.provinces.some((p) => !scope.provinces.includes(p))) {
    throw new AppError(403, 'OUT_OF_SCOPE', 'استان انتخاب‌شده خارج از محدوده مجاز شماست');
  }
  const effectiveProvinces = audience.provinces.length ? audience.provinces : [...scope.provinces];

  if (audience.mode === 'USERS') {
    const users = await prisma.user.findMany({
      where: { id: { in: audience.userIds } },
      select: { id: true, isActive: true, province: true },
    });
    if (users.length !== audience.userIds.length || users.some((u) => !u.isActive)) {
      throw new AppError(400, 'INVALID_AUDIENCE_USERS', 'برخی کاربران انتخاب‌شده معتبر یا فعال نیستند');
    }
    if (users.some((u) => !u.province || !scope.provinces.includes(u.province))) {
      throw new AppError(403, 'OUT_OF_SCOPE', 'برخی کاربران انتخاب‌شده خارج از محدوده استانی شما هستند');
    }
  }

  return { ...audience, provinces: effectiveProvinces };
}

function buildAudienceWhere(audience, scope) {
  const where = { isActive: true };
  if (audience.mode === 'USERS') {
    where.id = { in: audience.userIds };
    if (!scope.allProvinces) where.province = { in: scope.provinces };
    else if (audience.provinces.length) where.province = { in: audience.provinces };
    if (audience.excludeProvinces.length) where.province = { ...(where.province || {}), notIn: audience.excludeProvinces };
    if (audience.excludeJobRoles.length) where.jobRole = { notIn: audience.excludeJobRoles };
    return where;
  }
  if (!scope.allProvinces) {
    where.province = { in: audience.provinces.length ? audience.provinces : scope.provinces };
  } else if (audience.provinces.length) {
    where.province = { in: audience.provinces };
  }
  if (audience.excludeProvinces.length) {
    where.province = { ...(where.province || {}), notIn: audience.excludeProvinces };
  }
  if (audience.jobRoles.length) where.jobRole = { in: audience.jobRoles };
  if (audience.excludeJobRoles.length) {
    where.jobRole = where.jobRole ? { ...where.jobRole, notIn: audience.excludeJobRoles } : { notIn: audience.excludeJobRoles };
  }
  return where;
}

async function resolveAudienceForActor(actorId, audienceInput) {
  const scope = await resolveActorScope(actorId);
  const audience = await normalizeAudienceForActor(audienceInput, scope);
  return { scope, audience, where: buildAudienceWhere(audience, scope) };
}

export async function previewAudience(actor, audienceInput) {
  const { scope, audience, where } = await resolveAudienceForActor(actor.id, audienceInput);
  const [count, sample] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({ where, take: 10, select: { id: true, name: true, province: true, jobRole: true } }),
  ]);
  return {
    count,
    matchedCount: count,
    sample,
    audience,
    scope: { role: scope.actor.role, allProvinces: scope.allProvinces, provinces: scope.provinces },
  };
}

async function getCampaignForActor(actor, campaignId) {
  const campaign = await prisma.notificationCampaign.findUnique({
    where: { id: campaignId },
    include: { createdBy: { select: { id: true, name: true, email: true, role: true } } },
  });
  if (!campaign) throw new AppError(404, 'NOT_FOUND', 'کمپین اعلان یافت نشد');
  if (actor?.role !== 'SUPER_ADMIN' && campaign.createdById !== actor?.id) {
    throw new AppError(403, 'FORBIDDEN', 'دسترسی به این کمپین مجاز نیست');
  }
  return campaign;
}

export async function createCampaign({ actor, body, req } = {}) {
  const { audience } = await resolveAudienceForActor(actor.id, body.audience);
  const campaign = await prisma.notificationCampaign.create({
    data: {
      title: body.title,
      body: body.body,
      type: body.type || 'GENERAL',
      link: body.link || null,
      priority: body.priority || 'NORMAL',
      expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
      audience,
      status: 'DRAFT',
      createdById: actor.id,
    },
  });
  await safeLog({ userId: actor.id, action: 'NOTIFICATION_CAMPAIGN_CREATED', entity: 'NotificationCampaign', entityId: campaign.id, req, metadata: { audience } });
  return campaign;
}

export async function updateCampaign({ actor, id, body, req } = {}) {
  const existing = await getCampaignForActor(actor, id);
  if (existing.status !== 'DRAFT') throw new AppError(409, 'CAMPAIGN_NOT_EDITABLE', 'فقط کمپین پیش‌نویس قابل ویرایش است');
  const data = {};
  if (body.title !== undefined) data.title = body.title;
  if (body.body !== undefined) data.body = body.body;
  if (body.type !== undefined) data.type = body.type;
  if (body.link !== undefined) data.link = body.link || null;
  if (body.priority !== undefined) data.priority = body.priority;
  if (body.expiresAt !== undefined) data.expiresAt = body.expiresAt ? new Date(body.expiresAt) : null;
  if (body.audience !== undefined) {
    const { audience } = await resolveAudienceForActor(actor.id, body.audience);
    data.audience = audience;
  }
  if (!Object.keys(data).length) throw new AppError(400, 'VALIDATION_ERROR', 'هیچ فیلدی برای به‌روزرسانی ارسال نشده است');
  const campaign = await prisma.notificationCampaign.update({ where: { id }, data });
  await safeLog({ userId: actor.id, action: 'NOTIFICATION_CAMPAIGN_UPDATED', entity: 'NotificationCampaign', entityId: id, req, metadata: { fields: Object.keys(data) } });
  return campaign;
}

export async function scheduleCampaign({ actor, id, scheduledAt, req } = {}) {
  const existing = await getCampaignForActor(actor, id);
  if (!['DRAFT', 'SCHEDULED'].includes(existing.status)) {
    throw new AppError(409, 'CAMPAIGN_NOT_SCHEDULABLE', 'این کمپین در وضعیت فعلی قابل زمان‌بندی نیست');
  }
  const { audience } = await resolveAudienceForActor(actor.id, existing.audience);
  const date = new Date(scheduledAt);
  if (Number.isNaN(date.getTime())) throw new AppError(400, 'VALIDATION_ERROR', 'زمان‌بندی معتبر نیست');
  const campaign = await prisma.notificationCampaign.update({
    where: { id },
    data: { status: 'SCHEDULED', scheduledAt: date, audience, canceledAt: null, completedAt: null, startedAt: null, lastError: null },
  });
  await safeLog({ userId: actor.id, action: 'NOTIFICATION_CAMPAIGN_SCHEDULED', entity: 'NotificationCampaign', entityId: id, req, metadata: { scheduledAt: date.toISOString() } });
  return campaign;
}

export async function sendNowCampaign({ actor, id, req } = {}) {
  const existing = await getCampaignForActor(actor, id);
  if (!['DRAFT', 'SCHEDULED'].includes(existing.status)) {
    throw new AppError(409, 'CAMPAIGN_NOT_SENDABLE', 'این کمپین در وضعیت فعلی قابل ارسال نیست');
  }
  const { audience } = await resolveAudienceForActor(actor.id, existing.audience);
  const now = new Date();
  const campaign = await prisma.notificationCampaign.update({
    where: { id },
    data: { status: 'SCHEDULED', scheduledAt: now, audience, canceledAt: null, completedAt: null, startedAt: null, lastError: null },
  });
  await safeLog({ userId: actor.id, action: 'NOTIFICATION_CAMPAIGN_SEND_NOW', entity: 'NotificationCampaign', entityId: id, req });
  return campaign;
}

export async function cancelCampaign({ actor, id, req } = {}) {
  const existing = await getCampaignForActor(actor, id);
  if (['COMPLETED', 'FAILED', 'CANCELED'].includes(existing.status)) {
    throw new AppError(409, 'CAMPAIGN_NOT_CANCELABLE', 'این کمپین قابل لغو نیست');
  }
  const now = new Date();
  const campaign = await prisma.notificationCampaign.update({
    where: { id },
    data: { status: 'CANCELED', canceledAt: now, completedAt: now },
  });
  await safeLog({ userId: actor.id, action: 'NOTIFICATION_CAMPAIGN_CANCELED', entity: 'NotificationCampaign', entityId: id, req });
  return campaign;
}

export async function listCampaigns(actor, filters = {}) {
  const page = safePage(filters.page, 1);
  const limit = safeLimit(filters.limit, 10);
  const where = actor?.role === 'SUPER_ADMIN' ? {} : { createdById: actor.id };
  if (filters.status) where.status = filters.status;
  const [items, total] = await Promise.all([
    prisma.notificationCampaign.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      include: { createdBy: { select: { id: true, name: true, email: true, role: true } } },
    }),
    prisma.notificationCampaign.count({ where }),
  ]);
  // Attach readCount for each campaign.
  const withRead = await Promise.all(items.map(async (c) => {
    const readCount = await prisma.notification.count({ where: { campaignId: c.id, readAt: { not: null } } });
    return { ...c, readCount };
  }));
  return { items: withRead, meta: paginationMeta(page, limit, total) };
}

export async function getCampaignDetail(actor, id) {
  return getCampaignForActor(actor, id);
}

export async function listDeliveries(actor, id, filters = {}) {
  await getCampaignForActor(actor, id);
  const page = safePage(filters.page, 1);
  const limit = safeLimit(filters.limit, 20);
  const where = { notification: { campaignId: id } };
  if (filters.sendStatus) where.sendStatus = filters.sendStatus;
  const [items, total] = await Promise.all([
    prisma.notificationDelivery.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      include: {
        notification: { select: { id: true, userId: true, title: true, readAt: true, createdAt: true, user: { select: { id: true, name: true, email: true, phoneNumber: true } } } },
        device: { select: { id: true, platform: true, browser: true, os: true, deviceModel: true, appVersion: true, status: true } },
      },
    }),
    prisma.notificationDelivery.count({ where }),
  ]);
  return { items, meta: paginationMeta(page, limit, total) };
}

export async function getCampaignReport(actor, id) {
  await getCampaignForActor(actor, id);
  const deliveryWhere = { notification: { campaignId: id } };
  const [stored, viewed, totalDeliveries, grouped, appReceived, opened, deviceReceived, accepted] = await Promise.all([
    prisma.notification.count({ where: { campaignId: id } }),
    prisma.notification.count({ where: { campaignId: id, readAt: { not: null } } }),
    prisma.notificationDelivery.count({ where: deliveryWhere }),
    prisma.notificationDelivery.groupBy({ by: ['sendStatus'], where: deliveryWhere, _count: { _all: true } }),
    prisma.notificationDelivery.count({ where: { ...deliveryWhere, appReceivedAt: { not: null } } }),
    prisma.notificationDelivery.count({ where: { ...deliveryWhere, openedAt: { not: null } } }),
    prisma.notificationDelivery.count({ where: { ...deliveryWhere, deviceReceivedAt: { not: null } } }),
    prisma.notificationDelivery.count({ where: { ...deliveryWhere, acceptedAt: { not: null } } }),
  ]);
  const byStatus = { PENDING: 0, ACCEPTED: 0, FAILED: 0, SKIPPED: 0 };
  for (const row of grouped) byStatus[row.sendStatus] = row._count?._all ?? 0;
  return {
    campaignId: id,
    stored,
    viewed,
    totalDeliveries,
    accepted,
    failed: byStatus.FAILED,
    skipped: byStatus.SKIPPED,
    pending: byStatus.PENDING,
    appReceived,
    opened,
    deviceReceived,
    deviceReceiptUnknown: Math.max(0, accepted - deviceReceived),
    fcm: getFcmStatus(),
  };
}

async function failCampaign(id, reason, now = new Date()) {
  await prisma.notificationCampaign.updateMany({
    where: { id, status: { in: ['SCHEDULED', 'PROCESSING'] } },
    data: { status: 'FAILED', lastError: String(reason).slice(0, 2000), completedAt: now },
  });
}

async function sendDeliveryTasks(tasks, campaign, now) {
  if (!tasks.length) return;
  const fcmStatus = getFcmStatus();
  if (!fcmStatus.configured) {
    await prisma.notificationDelivery.updateMany({
      where: { id: { in: tasks.map((t) => t.deliveryId) }, sendStatus: 'PENDING' },
      data: { sendStatus: 'SKIPPED', fcmErrorCode: fcmStatus.reason || 'FCM_NOT_CONFIGURED', lastAttemptAt: now, nextAttemptAt: null },
    });
    return;
  }

  for (let offset = 0; offset < tasks.length; offset += FCM_BATCH_SIZE) {
    const chunk = tasks.slice(offset, offset + FCM_BATCH_SIZE);
    let response;
    try {
      response = await sendFcmBatch({
        tokens: chunk.map((task) => task.token),
        title: campaign.title,
        body: campaign.body,
        data: {
          notificationId: String(chunk[0]?.notificationId ?? ''),
          campaignId: campaign.id,
          type: campaign.type || 'GENERAL',
          link: campaign.link || '',
        },
        link: campaign.link || null,
        frontendUrl: env.FRONTEND_URL,
      });
    } catch (error) {
      logger.error('FCM batch failed', { campaignId: campaign.id, error: error?.message });
      await prisma.notificationDelivery.updateMany({
        where: { id: { in: chunk.map((t) => t.deliveryId) }, sendStatus: 'PENDING' },
        data: { sendStatus: 'FAILED', fcmErrorCode: 'FCM_REQUEST_FAILED', lastAttemptAt: now, nextAttemptAt: new Date(now.getTime() + RETRY_BASE_MS) },
      });
      continue;
    }

    if (!response.configured) {
      await prisma.notificationDelivery.updateMany({
        where: { id: { in: chunk.map((t) => t.deliveryId) }, sendStatus: 'PENDING' },
        data: { sendStatus: 'SKIPPED', fcmErrorCode: response.reason || 'FCM_NOT_CONFIGURED', lastAttemptAt: now, nextAttemptAt: null },
      });
      continue;
    }

    let configError = null;
    for (let index = 0; index < chunk.length; index += 1) {
      const task = chunk[index];
      const result = response.results[index];
      if (!result) continue;
      if (result.success) {
        await prisma.notificationDelivery.update({
          where: { id: task.deliveryId },
          data: {
            sendStatus: 'ACCEPTED',
            fcmMessageId: result.messageId,
            fcmErrorCode: null,
            acceptedAt: now,
            lastAttemptAt: now,
            nextAttemptAt: null,
            attempts: { increment: 1 },
          },
        });
        continue;
      }
      const attempts = (task.attempts || 0) + 1;
      const isTransient = result.kind === 'transient';
      const nextAttemptAt = isTransient && attempts < MAX_ATTEMPTS
        ? new Date(now.getTime() + RETRY_BASE_MS * (2 ** (attempts - 1)))
        : null;
      await prisma.notificationDelivery.update({
        where: { id: task.deliveryId },
        data: {
          sendStatus: 'FAILED',
          fcmErrorCode: result.errorCode || 'FCM_SEND_FAILED',
          lastAttemptAt: now,
          nextAttemptAt,
          attempts: { increment: 1 },
        },
      });
      if (result.kind === 'invalid_token' && task.deviceId) {
        await prisma.device.updateMany({
          where: { id: task.deviceId, fcmToken: task.token },
          data: { fcmTokenStatus: 'INVALID' },
        });
      }
      if (result.kind === 'config') configError = result.errorCode || 'FCM_CONFIG_ERROR';
    }
    if (configError) {
      await failCampaign(campaign.id, `FCM_CONFIG_ERROR:${configError}`, now);
      return;
    }
  }
}

async function processCampaign(campaign, now) {
  let scope;
  try {
    scope = await resolveActorScope(campaign.createdById);
  } catch {
    await failCampaign(campaign.id, 'SCOPE_CHANGED', now);
    return;
  }

  let audience;
  try {
    audience = normalizeAudienceInput(campaign.audience);
    if (!scope.allProvinces) {
      if (!audience.provinces.length || audience.provinces.some((p) => !scope.provinces.includes(p))) {
        throw new AppError(403, 'SCOPE_CHANGED', 'محدوده استانی سازنده تغییر کرده است');
      }
      if (audience.mode === 'USERS') {
        const users = await prisma.user.findMany({ where: { id: { in: audience.userIds } }, select: { id: true, isActive: true, province: true } });
        if (users.length !== audience.userIds.length || users.some((u) => !u.isActive || !u.province || !scope.provinces.includes(u.province))) {
          throw new AppError(403, 'SCOPE_CHANGED', 'برخی مخاطبان خارج از محدوده فعلی سازنده هستند');
        }
      }
    }
  } catch (error) {
    await failCampaign(campaign.id, error?.code === 'SCOPE_CHANGED' ? 'SCOPE_CHANGED' : 'INVALID_AUDIENCE', now);
    return;
  }

  const where = buildAudienceWhere(audience, scope);
  let lastId = null;
  let configFailed = false;

  while (true) {
    const current = await prisma.notificationCampaign.findUnique({ where: { id: campaign.id }, select: { status: true } });
    if (!current || current.status === 'CANCELED' || current.status === 'FAILED') {
      if (current?.status === 'CANCELED') {
        await prisma.notificationCampaign.updateMany({ where: { id: campaign.id, status: 'CANCELED', completedAt: null }, data: { completedAt: now } });
      }
      return;
    }

    const users = await prisma.user.findMany({
      where: { ...where, ...(lastId ? { id: { gt: lastId } } : {}) },
      orderBy: { id: 'asc' },
      take: USER_BATCH_SIZE,
      select: {
        id: true,
        devices: {
          where: { status: 'ACTIVE', fcmToken: { not: null }, fcmTokenStatus: 'VALID' },
          select: { id: true, platform: true, fcmToken: true },
        },
      },
    });
    if (!users.length) break;

    const tasks = [];
    for (const user of users) {
      const dedupeKey = `campaign:${campaign.id}:user:${user.id}`;
      let notification = null;
      let created = false;
      try {
        notification = await prisma.notification.create({
          data: {
            userId: user.id,
            title: campaign.title,
            body: campaign.body,
            type: campaign.type || 'GENERAL',
            link: campaign.link || null,
            priority: campaign.priority || 'NORMAL',
            expiresAt: campaign.expiresAt || null,
            campaignId: campaign.id,
            createdById: campaign.createdById,
            dedupeKey,
          },
        });
        created = true;
      } catch (error) {
        if (error?.code === 'P2002') {
          notification = await prisma.notification.findUnique({ where: { dedupeKey } });
        } else {
          throw error;
        }
      }
      if (!notification) continue;
      if (created) {
        try {
          const { publishToUser } = await import('./realtime.service.js');
          publishToUser(user.id, 'notification.created', { id: notification.id, type: notification.type, title: notification.title, campaignId: campaign.id, link: campaign.link || null });
        } catch { /* realtime optional */ }
        try {
          const { sendPushToUser } = await import('./push.service.js');
          void sendPushToUser(user.id, {
            title: campaign.title,
            body: campaign.body,
            type: 'TARGETED_ALERT',
            targetType: 'TARGETED_ALERT',
            targetId: notification.id,
            notificationId: notification.id,
            severity: (campaign.priority === 'CRITICAL' ? 'CRITICAL' : (campaign.priority === 'HIGH' ? 'IMPORTANT' : 'NORMAL')),
          });
        } catch { /* push optional */ }
      }
      if (!user.devices.length) continue;
      await prisma.notificationDelivery.createMany({
        data: user.devices.map((device) => ({ notificationId: notification.id, deviceId: device.id, platform: device.platform })),
        skipDuplicates: true,
      });
      const deliveries = await prisma.notificationDelivery.findMany({
        where: { notificationId: notification.id, deviceId: { in: user.devices.map((d) => d.id) }, sendStatus: 'PENDING' },
        select: { id: true, deviceId: true, attempts: true },
      });
      const tokenByDevice = new Map(user.devices.map((d) => [d.id, d.fcmToken]));
      for (const delivery of deliveries) {
        tasks.push({
          deliveryId: delivery.id,
          deviceId: delivery.deviceId,
          token: tokenByDevice.get(delivery.deviceId),
          notificationId: notification.id,
          attempts: delivery.attempts,
        });
      }
    }

    if (tasks.length) {
      await sendDeliveryTasks(tasks, campaign, now);
      const after = await prisma.notificationCampaign.findUnique({ where: { id: campaign.id }, select: { status: true } });
      if (after?.status === 'FAILED') { configFailed = true; break; }
    }

    lastId = users[users.length - 1].id;
    if (users.length < USER_BATCH_SIZE) break;
  }

  if (configFailed) return;
  const finalState = await prisma.notificationCampaign.findUnique({ where: { id: campaign.id }, select: { status: true } });
  if (finalState?.status === 'CANCELED') {
    await prisma.notificationCampaign.updateMany({ where: { id: campaign.id, status: 'CANCELED', completedAt: null }, data: { completedAt: now } });
    return;
  }
  if (finalState?.status === 'FAILED') return;
  const recipientCount = await prisma.notification.count({ where: { campaignId: campaign.id } });
  await prisma.notificationCampaign.updateMany({
    where: { id: campaign.id, status: 'PROCESSING' },
    data: { status: 'COMPLETED', completedAt: now, recipientCount },
  });
}

export async function retryFailedDeliveries({ now = new Date(), limit = 200 } = {}) {
  const deliveries = await prisma.notificationDelivery.findMany({
    where: {
      sendStatus: 'FAILED',
      nextAttemptAt: { lte: now },
      attempts: { lt: MAX_ATTEMPTS },
      notification: { campaign: { status: { in: ['PROCESSING', 'COMPLETED'] } } },
    },
    orderBy: { nextAttemptAt: 'asc' },
    take: limit,
    include: {
      device: { select: { id: true, status: true, fcmToken: true, fcmTokenStatus: true } },
      notification: { select: { id: true, campaign: { select: { id: true, title: true, body: true, type: true, link: true } } } },
    },
  });
  if (!deliveries.length) return 0;

  const byCampaign = new Map();
  for (const delivery of deliveries) {
    const campaign = delivery.notification?.campaign;
    if (!campaign) continue;
    const device = delivery.device;
    if (!device || device.status !== 'ACTIVE' || !device.fcmToken || device.fcmTokenStatus !== 'VALID') {
      await prisma.notificationDelivery.update({
        where: { id: delivery.id },
        data: { fcmErrorCode: 'TOKEN_UNAVAILABLE', nextAttemptAt: null, lastAttemptAt: now },
      });
      continue;
    }
    if (!byCampaign.has(campaign.id)) byCampaign.set(campaign.id, { campaign, tasks: [] });
    byCampaign.get(campaign.id).tasks.push({
      deliveryId: delivery.id,
      deviceId: device.id,
      token: device.fcmToken,
      notificationId: delivery.notification.id,
      attempts: delivery.attempts,
    });
  }

  for (const { campaign, tasks } of byCampaign.values()) {
    await sendDeliveryTasks(tasks, campaign, now);
  }
  return deliveries.length;
}

export async function processDueCampaigns({ now = new Date(), limit = MAX_CAMPAIGNS_PER_RUN } = {}) {
  const staleBefore = new Date(now.getTime() - STALE_PROCESSING_MS);
  await prisma.notificationCampaign.updateMany({
    where: { status: 'PROCESSING', OR: [{ startedAt: { lt: staleBefore } }, { startedAt: null }] },
    data: { status: 'SCHEDULED', scheduledAt: now, startedAt: null },
  });

  const due = await prisma.notificationCampaign.findMany({
    where: { status: 'SCHEDULED', scheduledAt: { lte: now } },
    orderBy: { scheduledAt: 'asc' },
    take: limit,
  });

  let processed = 0;
  for (const campaign of due) {
    const claimed = await prisma.notificationCampaign.updateMany({
      where: { id: campaign.id, status: 'SCHEDULED' },
      data: { status: 'PROCESSING', startedAt: now },
    });
    if (claimed.count !== 1) continue;
    processed += 1;
    try {
      await processCampaign(campaign, now);
    } catch (error) {
      logger.error('Notification campaign processing failed', { campaignId: campaign.id, error: error?.message });
      await failCampaign(campaign.id, error?.message || 'CAMPAIGN_PROCESSING_FAILED', now);
    }
  }

  await retryFailedDeliveries({ now });
  return { processed };
}
