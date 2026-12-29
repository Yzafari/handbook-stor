import { AppError } from '../utils/response.util.js';

// Session policy:
// - One active phone (Android/iOS) session per account. A new phone login
//   replaces the old phone session only; web sessions stay signed in.
// - Up to two active web (PC/laptop) sessions per account. A web login never
//   revokes the phone session. A third web device is rejected with a clear
//   error message instead of silently logging out another device.
export const MAX_WEB_SESSIONS = 2;

export const DEVICE_LIMIT_CODE = 'DEVICE_LIMIT_REACHED';

export const DEVICE_LIMIT_MESSAGE =
  'سقف دستگاه‌های مجاز تکمیل است: هر حساب می‌تواند هم‌زمان روی یک گوشی موبایل و حداکثر دو دستگاه کامپیوتر یا لپ‌تاپ فعال باشد. برای ورود با دستگاه جدید، از یکی از دستگاه‌های دیگر خارج شوید.';

export function sessionPlatformOf(platform) {
  return String(platform ?? '').toUpperCase() === 'MOBILE' ? 'MOBILE' : 'WEB';
}

/**
 * Apply the session limit policy inside the caller's transaction/lock.
 * Throws AppError(403, DEVICE_LIMIT_REACHED) when the web device limit is full.
 * A web login from the same deviceId replaces that device's old session instead
 * of taking a new slot.
 */
export async function applySessionPolicy(tx, { userId, platform, deviceId = null, now = new Date() }) {
  const sessionPlatform = sessionPlatformOf(platform);

  if (sessionPlatform === 'MOBILE') {
    await tx.refreshToken.updateMany({
      where: { userId, platform: 'MOBILE', revokedAt: null },
      data: { revokedAt: now },
    });
    return;
  }

  const activeWeb = await tx.refreshToken.findMany({
    where: {
      userId,
      platform: 'WEB',
      revokedAt: null,
      expiresAt: { gt: now },
    },
    select: { id: true, deviceId: true },
  });

  if (activeWeb.length < MAX_WEB_SESSIONS) return;

  const sameDevice = deviceId ? activeWeb.find((row) => row.deviceId === deviceId) : null;
  if (sameDevice) {
    await tx.refreshToken.updateMany({
      where: { id: sameDevice.id, revokedAt: null },
      data: { revokedAt: now },
    });
    return;
  }

  throw new AppError(403, DEVICE_LIMIT_CODE, DEVICE_LIMIT_MESSAGE);
}
