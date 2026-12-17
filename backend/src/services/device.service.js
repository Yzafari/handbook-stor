import prisma from '../config/database.js';
import { AppError } from '../utils/response.util.js';
import logger from '../utils/logger.util.js';

function platformOf(p) {
  const v = String(p || '').toUpperCase();
  if (v === 'WEB' || v === 'MOBILE') return v;
  throw new AppError(400, 'INVALID_PLATFORM', 'پلتفرم نامعتبر است');
}

export async function logSecurityEvent({ userId = null, type, details = null, ip = null, userAgent = null }) {
  try {
    await prisma.securityEvent.create({ data: { userId, type, details, ip, userAgent } });
  } catch (err) {
    logger.warn('security event log failed', { message: err?.message });
  }
}

export async function listDevices(userId) {
  return prisma.device.findMany({
    where: { userId },
    orderBy: [{ platform: 'asc' }, { createdAt: 'desc' }],
    select: {
      id: true, platform: true, installationId: true, browser: true, os: true,
      deviceModel: true, appVersion: true, status: true, lastActivityAt: true,
      revokedAt: true, createdAt: true,
    },
  });
}

function deviceInfoToColumns(info) {
  const out = {};
  if (info?.browser) out.browser = String(info.browser).slice(0, 120);
  if (info?.os) out.os = String(info.os).slice(0, 120);
  if (info?.deviceModel) out.deviceModel = String(info.deviceModel).slice(0, 120);
  if (info?.appVersion) out.appVersion = String(info.appVersion).slice(0, 60);
  return out;
}

export async function registerDevice({ userId, platform, installationId, deviceInfo = {}, publicKey = null, ip = null, userAgent = null }) {
  const plat = platformOf(platform);
  if (typeof installationId !== 'string' || installationId.length < 8 || installationId.length > 128) {
    throw new AppError(400, 'INVALID_INSTALLATION_ID', 'شناسه نصب نامعتبر است');
  }

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) throw new AppError(404, 'NOT_FOUND', 'کاربر یافت نشد');

  // If this exact device already exists, touch it.
  const existing = await prisma.device.findUnique({
    where: { userId_platform_installationId: { userId, platform: plat, installationId } },
  });
  if (existing && existing.status === 'ACTIVE') {
    await prisma.device.update({ where: { id: existing.id }, data: { lastActivityAt: new Date(), ...deviceInfoToColumns(deviceInfo) } });
    await logSecurityEvent({ userId, type: 'DEVICE_LOGIN_SUCCESS', details: { platform: plat, installationId, deviceId: existing.id }, ip, userAgent });
    return { status: 'ACTIVE', device: existing, challengeId: null };
  }

  // Determine if another active device of same platform exists.
  const activeOther = await prisma.device.findFirst({
    where: { userId, platform: plat, status: 'ACTIVE' },
  });
  if (activeOther && activeOther.installationId !== installationId) {
    await logSecurityEvent({ userId, type: 'DEVICE_CONFLICT', details: { platform: plat, installationId, activeDeviceId: activeOther.id }, ip, userAgent });
    throw new AppError(409, 'DEVICE_CONFLICT', 'یک دستگاه فعال دیگر از همین نوع وجود دارد. ابتدا آن را غیرفعال کنید.');
  }

  // Create or reuse device row, then activate (no OTP step).
  let device = existing;
  if (!device) {
    device = await prisma.device.create({
      data: {
        userId,
        platform: plat,
        installationId,
        status: 'ACTIVE',
        publicKey: publicKey || null,
        lastActivityAt: new Date(),
        ...deviceInfoToColumns(deviceInfo),
      },
    });
  } else {
    device = await prisma.device.update({
      where: { id: existing.id },
      data: { status: 'ACTIVE', revokedAt: null, publicKey: publicKey || existing.publicKey, lastActivityAt: new Date(), ...deviceInfoToColumns(deviceInfo) },
    });
  }

  await logSecurityEvent({ userId, type: 'DEVICE_REGISTERED', details: { platform: plat, installationId, deviceId: device.id }, ip, userAgent });
  return { status: 'ACTIVE', device, challengeId: null };
}

export async function revokeDevice({ userId, deviceId, ip = null, userAgent = null }) {
  const device = await prisma.device.findUnique({ where: { id: deviceId } });
  if (!device || device.userId !== userId) throw new AppError(404, 'NOT_FOUND', 'دستگاه یافت نشد');
  if (device.status === 'REVOKED') return device;
  const updated = await prisma.device.update({
    where: { id: deviceId },
    data: { status: 'REVOKED', revokedAt: new Date() },
  });
  await logSecurityEvent({ userId, type: 'DEVICE_REVOKED', details: { deviceId, platform: device.platform }, ip, userAgent });
  return updated;
}
