import prisma from '../config/database.js';
import { AppError } from '../utils/response.util.js';

/**
 * New SafetyMessage metadata columns (location, videoUrl) arrive with the
 * additive migration add_safety_message_metadata. Until that migration runs in
 * the deployment window this flag stays false, so every query/write explicitly
 * selects only the legacy columns and cannot fail on a missing column.
 */
export function isSafetyMetadataEnabled() {
  return process.env.SAFETY_METADATA_ENABLED === 'true';
}

const SAFETY_BASE_FIELDS = {
  id: true,
  userId: true,
  text: true,
  recordNo: true,
  status: true,
  reviewNote: true,
  reviewedById: true,
  reviewedAt: true,
  createdAt: true,
  updatedAt: true,
};

export function safetyMessageSelect(metadataEnabled = isSafetyMetadataEnabled()) {
  return {
    ...SAFETY_BASE_FIELDS,
    ...(metadataEnabled ? { location: true, videoUrl: true } : {}),
  };
}

/**
 * Create a user-submitted safety message awaiting admin review.
 * Status is always PENDING at creation; only the admin endpoint may change it.
 */
export async function createSafetyMessage(userId, payload = {}) {
  if (!userId) throw new AppError(401, 'UNAUTHORIZED', 'کاربر احراز هویت نشده است');

  const text = typeof payload.text === 'string' ? payload.text.trim() : '';
  if (!text) throw new AppError(400, 'VALIDATION_ERROR', 'متن پیام ایمنی الزامی است');

  const recordNo = typeof payload.recordNo === 'string' ? payload.recordNo.trim() : '';

  const data = {
    userId,
    text,
    recordNo: recordNo || null,
    status: 'PENDING',
  };

  if (isSafetyMetadataEnabled()) {
    const location = typeof payload.location === 'string' ? payload.location.trim() : '';
    const videoUrl = typeof payload.videoUrl === 'string' ? payload.videoUrl.trim() : '';
    if (location) data.location = location.slice(0, 255);
    if (videoUrl) data.videoUrl = videoUrl.slice(0, 2000);
  }

  return prisma.safetyMessage.create({
    data,
    select: safetyMessageSelect(),
  });
}

/**
 * List the signed-in user's own safety messages, newest first.
 * Shared by web and mobile so both show the same recent list.
 */
export async function listUserSafetyMessages(userId, limit = 50) {
  if (!userId) throw new AppError(401, 'UNAUTHORIZED', 'کاربر احراز هویت نشده است');
  const take = Math.min(Math.max(Number(limit) || 50, 1), 100);
  return prisma.safetyMessage.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take,
    select: safetyMessageSelect(),
  });
}

/**
 * List safety messages, optionally filtered by ?status=.
 */
const SAFETY_MESSAGE_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'];

export async function listSafetyMessages(query = {}) {
  const status = typeof query.status === 'string' ? query.status.trim().toUpperCase() : '';
  const where = SAFETY_MESSAGE_STATUSES.includes(status) ? { status } : {};

  return prisma.safetyMessage.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    select: {
      ...safetyMessageSelect(),
      user: { select: { id: true, name: true, email: true, phoneNumber: true } },
    },
  });
}

/**
 * Approve or reject a single safety message. Status is only ever changed here,
 * and every decision records who made it and when.
 */
/**
 * Like state for a safety video for the current user, plus total like count.
 */
export async function getSafetyVideoLikeState(userId, videoId) {
  if (!videoId) throw new AppError(400, 'VALIDATION_ERROR', 'شناسه ویدیو الزامی است');
  const [row, total] = await Promise.all([
    userId
      ? prisma.safetyVideoLike.findUnique({
          where: { userId_videoId: { userId, videoId } },
          select: { liked: true },
        })
      : null,
    prisma.safetyVideoLike.count({ where: { videoId, liked: true } }),
  ]);
  return { liked: Boolean(row?.liked), count: total };
}

export async function setSafetyVideoLike(userId, videoId, liked) {
  if (!userId) throw new AppError(401, 'UNAUTHORIZED', 'کاربر احراز هویت نشده است');
  if (!videoId) throw new AppError(400, 'VALIDATION_ERROR', 'شناسه ویدیو الزامی است');
  const value = Boolean(liked);
  const existing = await prisma.safetyVideoLike.findUnique({
    where: { userId_videoId: { userId, videoId } },
    select: { id: true },
  });
  if (existing) {
    await prisma.safetyVideoLike.update({ where: { id: existing.id }, data: { liked: value } });
  } else {
    await prisma.safetyVideoLike.create({ data: { userId, videoId, liked: value } });
  }
  const total = await prisma.safetyVideoLike.count({ where: { videoId, liked: true } });
  return { liked: value, count: total };
}

export async function listSafetyVideoComments(videoId) {
  if (!videoId) throw new AppError(400, 'VALIDATION_ERROR', 'شناسه ویدیو الزامی است');
  const rows = await prisma.safetyVideoComment.findMany({
    where: { videoId },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      videoId: true,
      authorName: true,
      text: true,
      createdAt: true,
      updatedAt: true,
      user: { select: { name: true } },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    videoId: row.videoId,
    authorName: row.authorName || row.user?.name || 'همکار ناشناس',
    text: row.text,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

export async function addSafetyVideoComment(userId, videoId, payload = {}) {
  if (!userId) throw new AppError(401, 'UNAUTHORIZED', 'کاربر احراز هویت نشده است');
  if (!videoId) throw new AppError(400, 'VALIDATION_ERROR', 'شناسه ویدیو الزامی است');
  const text = typeof payload.text === 'string' ? payload.text.trim() : '';
  if (!text) throw new AppError(400, 'VALIDATION_ERROR', 'متن دیدگاه الزامی است');
  if (text.length > 500) throw new AppError(400, 'VALIDATION_ERROR', 'متن دیدگاه نباید بیش از ۵۰۰ نویسه باشد');
  const authorName = typeof payload.authorName === 'string' ? payload.authorName.trim().slice(0, 50) : '';
  const created = await prisma.safetyVideoComment.create({
    data: {
      userId,
      videoId,
      authorName: authorName || null,
      text,
    },
    select: {
      id: true,
      videoId: true,
      authorName: true,
      text: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  return {
    ...created,
    authorName: created.authorName || 'همکار ناشناس',
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
  };
}

export async function moderateSafetyMessage(id, status, reviewedById, reviewNote) {
  if (!id) throw new AppError(400, 'VALIDATION_ERROR', 'شناسه پیام ایمنی الزامی است');
  if (status !== 'APPROVED' && status !== 'REJECTED') {
    throw new AppError(400, 'VALIDATION_ERROR', 'وضعیت بازبینی نامعتبر است');
  }

  const existing = await prisma.safetyMessage.findUnique({
    where: { id },
    select: safetyMessageSelect(),
  });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'پیام ایمنی یافت نشد');

  const note = typeof reviewNote === 'string' ? reviewNote.trim() : '';

  return prisma.safetyMessage.update({
    where: { id },
    data: {
      status,
      reviewedById: reviewedById ? String(reviewedById) : null,
      reviewNote: note || null,
      reviewedAt: new Date(),
    },
    select: safetyMessageSelect(),
  });
}
