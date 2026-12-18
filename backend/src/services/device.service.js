import prisma from '../config/database.js';
import { AppError } from '../utils/response.util.js';
import logger from '../utils/logger.util.js';

function platformOf(p) {
  const v = String(p || '').toUpperCase();
  if (v === 'WEB' || v === 'MOBILE') return v;
  throw new AppError(400, 'INVALID_PLATFORM', 'پلتفرم نامعتبر است');
}

function toPublicDevice(device) {
  if (!device) return device;
  const { fcmToken, ...safe } = device;
  return safe;
}

export async function logSecurityEvent({ userId = null, type, details = null, ip = null, userAgent = null }) {
  try {
    await prisma.securityEvent.create({ data: { userId, type, details, ip, userAgent } });
  } catch (err) {
    logger.warn('security event log failed', { message: err?.message });
  }
}

export async function listDevices(userId) {
  const devices = await prisma.device.findMany({
    where: { userId },
    orderBy: [{ platform: 'asc' }, { createdAt: 'desc' }],
    select: {
      id: true, platform: true, installationId: true, browser: true, os: true,
      deviceModel: true, appVersion: true, status: true, lastActivityAt: true,
      revokedAt: true, createdAt: true, updatedAt: true,
      fcmTokenStatus: true, notificationPermission: true,
    },
  });
  return devices;
}

function deviceInfoToColumns(info) {
  const out = {};
  if (info?.browser) out.browser = String(info.browser).slice(0, 120);
  if (info?.os) out.os = String(info.os).slice(0, 120);
  if (info?.deviceModel) out.deviceModel = String(info.deviceModel).slice(0, 120);
  if (info?.appVersion) out.appVersion = String(info.appVersion).slice(0, 60);
  return out;
}

function normalizePermission(value) {
  const v = String(value || '').toUpperCase();
  if (v === 'GRANTED' || v === 'DENIED' || v === 'UNKNOWN') return v;
  return undefined;
}

export async function registerDevice({
  userId, platform, installationId, deviceInfo = {}, publicKey = null,
  fcmToken, notificationPermission, ip = null, userAgent = null,
}) {
  const plat = platformOf(platform);
  if (typeof installationId !== 'string' || installationId.length < 8 || installationId.length > 128) {
    throw new AppError(400, 'INVALID_INSTALLATION_ID', 'شناسه نصب نامعتبر است');
  }

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) throw new AppError(404, 'NOT_FOUND', 'کاربر یافت نشد');

  const tokenProvided = fcmToken !== undefined;
  const token = tokenProvided ? (fcmToken ? String(fcmToken).trim() : null) : undefined;
  const permission = normalizePermission(notificationPermission);

  const result = await prisma.$transaction(async (tx) => {
    // A push token belongs to one physical app installation. If the same token
    // or installation was previously bound to another account, detach the token
    // from that old binding so pushes never cross accounts.
    if (token) {
      await tx.device.updateMany({
        where: { fcmToken: token, NOT: { userId, platform: plat, installationId } },
        data: { fcmToken: null, fcmTokenStatus: 'UNKNOWN' },
      });
    }
    await tx.device.updateMany({
      where: { platform: plat, installationId, NOT: { userId } },
      data: { fcmToken: null, fcmTokenStatus: 'UNKNOWN' },
    });

    const existing = await tx.device.findUnique({
      where: { userId_platform_installationId: { userId, platform: plat, installationId } },
    });

    const tokenData = tokenProvided
      ? { fcmToken: token, fcmTokenStatus: token ? 'VALID' : 'UNKNOWN' }
      : {};
    const permissionData = permission ? { notificationPermission: permission } : {};

    if (existing) {
      const updated = await tx.device.update({
        where: { id: existing.id },
        data: {
          status: 'ACTIVE',
          revokedAt: null,
          lastActivityAt: new Date(),
          ...(publicKey ? { publicKey } : {}),
          ...deviceInfoToColumns(deviceInfo),
          ...tokenData,
          ...permissionData,
        },
      });
      return { created: false, wasActive: existing.status === 'ACTIVE', device: updated };
    }

    const created = await tx.device.create({
      data: {
        userId,
        platform: plat,
        installationId,
        status: 'ACTIVE',
        publicKey: publicKey || null,
        lastActivityAt: new Date(),
        ...deviceInfoToColumns(deviceInfo),
        ...(tokenProvided ? { fcmToken: token, fcmTokenStatus: token ? 'VALID' : 'UNKNOWN' } : {}),
        ...(permission ? { notificationPermission: permission } : {}),
      },
    });
    return { created: true, wasActive: false, device: created };
  });

  if (result.created) {
    await logSecurityEvent({ userId, type: 'DEVICE_REGISTERED', details: { platform: plat, installationId, deviceId: result.device.id }, ip, userAgent });
  } else if (result.wasActive) {
    await logSecurityEvent({ userId, type: 'DEVICE_LOGIN_SUCCESS', details: { platform: plat, installationId, deviceId: result.device.id }, ip, userAgent });
  } else {
    await logSecurityEvent({ userId, type: 'DEVICE_REGISTERED', details: { platform: plat, installationId, deviceId: result.device.id }, ip, userAgent });
  }

  return { status: 'ACTIVE', device: toPublicDevice(result.device), challengeId: null };
}

export async function revokeDevice({ userId, deviceId, ip = null, userAgent = null }) {
  const device = await prisma.device.findUnique({ where: { id: deviceId } });
  if (!device || device.userId !== userId) throw new AppError(404, 'NOT_FOUND', 'دستگاه یافت نشد');
  if (device.status === 'REVOKED' && !device.fcmToken) return toPublicDevice(device);
  const updated = await prisma.device.update({
    where: { id: deviceId },
    data: { status: 'REVOKED', revokedAt: new Date(), fcmToken: null, fcmTokenStatus: 'UNKNOWN' },
  });
  await logSecurityEvent({ userId, type: 'DEVICE_REVOKED', details: { deviceId, platform: device.platform }, ip, userAgent });
  return toPublicDevice(updated);
}
