import { toPersianDigits } from '../../utils/format.js';

export const DAY_MS = 24 * 60 * 60 * 1000;
export const EXPIRING_THRESHOLD_DAYS = 10;
export const SUBSCRIPTION_EXPIRED_MESSAGE = 'اشتراک شما منقضی شده است';
export const SUBSCRIPTION_EXPIRED_CODE = 'SUBSCRIPTION_EXPIRED';

export function parseTime(value) {
  if (!value) return null;
  const time = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

/** Difference between the device clock and the server clock at fetch time. */
export function clockOffsetFromStatus(statusData, localReceivedAtMs = Date.now()) {
  const serverNow = parseTime(statusData?.serverTime);
  if (serverNow === null) return 0;
  return localReceivedAtMs - serverNow;
}

/** Server-clock corrected remaining days; never negative. */
export function daysRemainingAt(statusData, localNowMs = Date.now(), clockOffsetMs = 0) {
  if (!statusData) return 0;
  if (statusData.status === 'expired' || statusData.status === 'none') return 0;
  const expires = parseTime(statusData.expiresAt);
  if (expires === null) return 0;
  const serverNow = localNowMs - clockOffsetMs;
  return Math.max(0, Math.ceil((expires - serverNow) / DAY_MS));
}

/** Re-evaluates status locally between server fetches (clock-corrected). */
export function effectiveStatus(statusData, localNowMs = Date.now(), clockOffsetMs = 0) {
  if (!statusData) return null;
  const status = statusData.status;
  if (status === 'trial' || status === 'expiring' || status === 'active') {
    const expires = parseTime(statusData.expiresAt);
    if (expires !== null) {
      const serverNow = localNowMs - clockOffsetMs;
      if (expires <= serverNow) return 'expired';
      if (status === 'active') {
        const days = Math.max(0, Math.ceil((expires - serverNow) / DAY_MS));
        if (days > 0 && days <= EXPIRING_THRESHOLD_DAYS) return 'expiring';
      }
    }
  }
  return status;
}

export function isTrialStatus(status) {
  return status === 'trial';
}

export function isExpiredStatus(status) {
  return status === 'expired' || status === 'none';
}

export function isExpiringStatus(status) {
  return status === 'expiring';
}

export function isActiveStatus(status) {
  return status === 'active';
}

export function shouldShowCountdown(status, daysRemaining) {
  if (!status || isExpiredStatus(status)) return false;
  if (status !== 'trial' && status !== 'expiring' && status !== 'active') return false;
  return Number.isFinite(daysRemaining) && daysRemaining > 0 && daysRemaining <= EXPIRING_THRESHOLD_DAYS;
}

export function countdownText(daysRemaining) {
  return `${toPersianDigits(daysRemaining)} روز مانده به پایان اشتراک`;
}

/** Pages where a 402 SUBSCRIPTION_EXPIRED must not redirect or refresh. */
export const ALLOWED_WHEN_EXPIRED = [
  '/pricing', '/checkout', '/market', '/subscription', '/profile',
  '/settings', '/payment', '/seller', '/store', '/user',
];

export function isAllowedWhenExpiredPath(pathname = '') {
  return ALLOWED_WHEN_EXPIRED.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/** Asks the subscription context to re-fetch status without any redirect. */
export function notifySubscriptionRefresh() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('subscription:refresh'));
  }
}

/** Delay in ms until the next midnight in Asia/Tehran (UTC+3:30, no DST). */
export function nextTehranMidnightDelay(localNowMs = Date.now()) {
  const TEHRAN_OFFSET_MS = (3 * 60 + 30) * 60 * 1000;
  const tehran = new Date(localNowMs + TEHRAN_OFFSET_MS);
  const nextTehranMidnightUtc = Date.UTC(
    tehran.getUTCFullYear(),
    tehran.getUTCMonth(),
    tehran.getUTCDate() + 1,
  ) - TEHRAN_OFFSET_MS;
  return Math.max(1000, nextTehranMidnightUtc - localNowMs);
}
