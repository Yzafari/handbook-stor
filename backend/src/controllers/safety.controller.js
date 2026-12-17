import fs from 'node:fs/promises';
import { ok } from '../utils/response.util.js';
import { env } from '../config/env.js';
import { listSafetyMessages, listUserSafetyMessages, moderateSafetyMessage } from '../services/safety.service.js';
import { sendSafetyMessageToBale } from '../services/bale.service.js';

/**
 * آدرس عمومی فایل آپلودشده. آپلودها از مسیر /uploads سرو می‌شوند.
 */
function buildUploadUrl(filename) {
  const origin = (env.PUBLIC_API_URL || env.APP_BASE_URL || `http://localhost:${env.PORT}`).replace(/\/+$/, '');
  return `${origin}/uploads/safety/${encodeURIComponent(filename)}`;
}

/**
 * فرم تب ایمنی را می‌گیرد و به صورت PV به بله می‌فرستد.
 * کاربر اپلیکیشن هیچ‌وقت بله را نمی‌بیند؛ همه‌چیز روی سرور انجام می‌شود.
 */
export async function sendBalePvHandler(req, res, next) {
  const uploaded = req.file;
  try {
    const result = await sendSafetyMessageToBale({
      authorName: req.body?.authorName,
      location: req.body?.location,
      text: req.body?.text,
      videoUrl: uploaded ? buildUploadUrl(uploaded.filename) : null,
    });
    return ok(res, result, 'پیام شما با موفقیت به دست ما رسید');
  } catch (error) {
    // If Bale rejects the message, keep no orphan upload behind.
    if (uploaded?.path) {
      await fs.unlink(uploaded.path).catch(() => {});
    }
    return next(error);
  }
}

/**
 * List the signed-in user's own safety messages.
 */
export async function listMySafetyMessagesHandler(req, res, next) {
  try {
    const messages = await listUserSafetyMessages(req.user?.id, req.query?.limit);
    return ok(res, messages);
  } catch (error) {
    return next(error);
  }
}

/**
 * List safety messages awaiting review (optionally filtered by ?status=).
 */
export async function listSafetyMessagesHandler(req, res, next) {
  try {
    const messages = await listSafetyMessages(req.query);
    return ok(res, messages);
  } catch (error) {
    return next(error);
  }
}

/**
 * Approve a single safety message. Only the admin endpoint may change status.
 */
export async function approveSafetyMessageHandler(req, res, next) {
  try {
    const message = await moderateSafetyMessage(
      req.params.id,
      'APPROVED',
      req.user?.id,
      req.body?.reviewNote,
    );
    return ok(res, message);
  } catch (error) {
    return next(error);
  }
}

/**
 * Reject a single safety message.
 */
export async function rejectSafetyMessageHandler(req, res, next) {
  try {
    const message = await moderateSafetyMessage(
      req.params.id,
      'REJECTED',
      req.user?.id,
      req.body?.reviewNote,
    );
    return ok(res, message);
  } catch (error) {
    return next(error);
  }
}
