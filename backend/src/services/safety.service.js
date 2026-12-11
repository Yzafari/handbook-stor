import prisma from '../config/database.js';
import { AppError } from '../utils/response.util.js';

/**
 * Create a user-submitted safety message awaiting admin review.
 * Status is always PENDING at creation; only the admin endpoint may change it.
 */
export async function createSafetyMessage(userId, payload = {}) {
  if (!userId) throw new AppError(401, 'UNAUTHORIZED', 'کاربر احراز هویت نشده است');

  const text = typeof payload.text === 'string' ? payload.text.trim() : '';
  if (!text) throw new AppError(400, 'VALIDATION_ERROR', 'متن پیام ایمنی الزامی است');

  const recordNo = typeof payload.recordNo === 'string' ? payload.recordNo.trim() : '';

  return prisma.safetyMessage.create({
    data: {
      userId,
      text,
      recordNo: recordNo || null,
      status: 'PENDING',
    },
  });
}

/**
 * List safety messages, optionally filtered by ?status=.
 */
export async function listSafetyMessages(query = {}) {
  const status = typeof query.status === 'string' ? query.status.trim().toUpperCase() : '';
  const where = status ? { status } : {};

  return prisma.safetyMessage.findMany({
    where,
    orderBy: { createdAt: 'desc' },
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

  const existing = await prisma.safetyMessage.findUnique({ where: { id } });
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
  });
}
