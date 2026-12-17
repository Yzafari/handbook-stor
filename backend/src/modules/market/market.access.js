export const DEFAULT_TRIAL_DAYS = 7;
export const MAX_TRIAL_DAYS = 365;

/** Accepts only an integer in [0, 365]; anything else falls back to the default. */
export function normalizeTrialDays(value) {
  const days = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (!Number.isInteger(days) || days < 0 || days > MAX_TRIAL_DAYS) {
    return DEFAULT_TRIAL_DAYS;
  }
  return days;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function toValidDate(value) {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function isWithinTrial(createdAt, trialDays, now = new Date()) {
  const start = toValidDate(createdAt);
  const current = toValidDate(now);

  if (!start || !current) return false;
  if (typeof trialDays !== 'number' || !Number.isFinite(trialDays) || trialDays <= 0) return false;

  const trialEnd = start.getTime() + trialDays * MS_PER_DAY;
  return current.getTime() < trialEnd;
}

export function getPurchaseAccess({ activeSubscription, createdAt, trialDays, now = new Date() } = {}) {
  if (activeSubscription) {
    return { allowed: true, reason: 'SUBSCRIPTION' };
  }

  if (isWithinTrial(createdAt, trialDays, now)) {
    return { allowed: true, reason: 'TRIAL' };
  }

  return { allowed: false, reason: 'NONE' };
}
