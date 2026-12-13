import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';
import { sanitizeLinemanProfile } from './lineman.profile.js';

function toRow(profile) {
  return {
    level: profile.level,
    totalScore: profile.totalScore,
    coins: profile.coins,
    deathStreak: profile.deathStreak,
    inventory: profile.inventory,
    equipped: profile.equipped,
    settings: profile.settings,
    clientUpdatedAt: profile.updatedAt,
  };
}

function toProfile(row) {
  if (!row) return null;
  return {
    level: row.level,
    totalScore: row.totalScore,
    coins: row.coins,
    deathStreak: row.deathStreak,
    inventory: row.inventory,
    equipped: row.equipped,
    settings: row.settings,
    updatedAt: row.clientUpdatedAt,
  };
}

/** Stored progress of one account, or `null` when the game was never saved. */
export async function getProfile(userId) {
  return toProfile(await prisma.linemanProfile.findUnique({ where: { userId } }));
}

/** Replaces the stored progress with the sanitized client copy and returns it. */
export async function saveProfile(userId, input) {
  const profile = sanitizeLinemanProfile(input);
  if (!profile) throw new AppError(400, 'INVALID_LINEMAN_PROFILE', 'ساختار پیشرفت بازی معتبر نیست');
  const row = await prisma.linemanProfile.upsert({
    where: { userId },
    create: { userId, ...toRow(profile) },
    update: toRow(profile),
  });
  return toProfile(row);
}
