import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';
import { DEFAULT_TRIAL_DAYS, normalizeTrialDays } from './market.access.js';

const DEFAULT_SETTINGS = {
  'trial.days': DEFAULT_TRIAL_DAYS,
  'gift.threshold': 0,
};

/**
 * Authoritative trial duration from MarketSetting. Falls back to the default
 * (7 days) when the row is missing, invalid, or the database is unavailable.
 */
export async function getTrialDays() {
  try {
    const row = await prisma.marketSetting.findUnique({ where: { key: 'trial.days' } });
    if (!row) return DEFAULT_TRIAL_DAYS;
    const value = typeof row.value === 'number' || typeof row.value === 'string' ? row.value : NaN;
    const days = normalizeTrialDays(typeof value === 'string' ? Number(value) : value);
    return days;
  } catch {
    return DEFAULT_TRIAL_DAYS;
  }
}

export async function getMarketSettings() {
  const rows = await prisma.marketSetting.findMany({
    select: { key: true, value: true },
  });

  const stored = Object.fromEntries(rows.map((row) => [row.key, row.value]));

  return { ...DEFAULT_SETTINGS, ...stored };
}

export async function updateMarketSetting(key, value, userId) {
  if (key === 'trial.days') {
    if (!Number.isInteger(value) || value < 0 || value > 365) {
      throw new AppError(400, 'INVALID_SETTING_VALUE', 'trial.days must be an integer between 0 and 365');
    }
  }

  if (key === 'gift.threshold') {
    if (!Number.isInteger(value) || value < 0) {
      throw new AppError(400, 'INVALID_SETTING_VALUE', 'gift.threshold must be an integer greater than or equal to 0');
    }
  }

  if (key === 'excel.sheet.password') {
    if (typeof value !== 'string' || value.length < 4) {
      throw new AppError(400, 'INVALID_SETTING_VALUE', 'excel.sheet.password must be a string');
    }
  }

  await prisma.marketSetting.upsert({
    where: { key },
    create: { key, value, updatedById: userId },
    update: { value, updatedById: userId },
  });

  return getMarketSettings();
}
