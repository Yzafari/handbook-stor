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
