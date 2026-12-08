import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';

const DEFAULT_SETTINGS = {
  'trial.days': 7,
  'gift.threshold': 0,
};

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

  await prisma.marketSetting.upsert({
    where: { key },
    create: { key, value, updatedById: userId },
    update: { value, updatedById: userId },
  });

  return getMarketSettings();
}
