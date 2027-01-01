import fs from 'node:fs/promises';
import { ok } from '../utils/response.util.js';
import { env } from '../config/env.js';
import { listSafetyMessages, listUserSafetyMessages, moderateSafetyMessage, getSafetyVideoLikeState, setSafetyVideoLike, listSafetyVideoComments, addSafetyVideoComment } from '../services/safety.service.js';
import { sendSafetyMessageToBale } from '../services/bale.service.js';
import { getSafetyVideosJson, writeSafetyVideosFeed, normalizeSafetyVideo } from '../services/safetyVideos.service.js';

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
export async function getSafetyVideosFeedHandler(req, res, next) {
  try {
    const feed = await getSafetyVideosJson();
    res.set('Cache-Control', 'public, max-age=3600');
    res.set('ETag', `"${Buffer.from(JSON.stringify(feed.updatedAt || '')).toString('base64')}"`);
    return ok(res, feed);
  } catch (error) {
    return next(error);
  }
}

export async function updateSafetyVideosFeedHandler(req, res, next) {
  try {
    const videos = Array.isArray(req.body?.videos) ? req.body.videos.map(normalizeSafetyVideo) : [];
    const feed = await writeSafetyVideosFeed(videos, req.body?.updatedAt);
    return ok(res, feed);
  } catch (error) {
    return next(error);
  }
}

/** Bale webhook receiver: admin posts a video link to the bot; we extract metadata and update feed. */
export async function baleWebhookHandler(req, res, next) {
  try {
    // Verify the webhook secret when configured, to prevent spoofed updates.
    const expected = env.BALE_WEBHOOK_SECRET;
    if (expected) {
      const supplied =
        req.headers['x-telegram-bot-api-secret-token'] ||
        req.headers['x-bale-bot-api-secret-token'] ||
        req.query?.secret;
      if (supplied !== expected) {
        return res.status(401).json({ ok: false, error: 'invalid secret' });
      }
    }
    const message = req.body?.message || req.body?.edited_message || req.body?.channel_post;
    const text = message?.text || message?.caption || '';
    // Best-effort: if an admin sends an Aparat link, append it to the feed.
    const urlMatch = String(text).match(/https?:\/\/[^\s]+aparat[^\s]*/i);
    if (urlMatch) {
      const feed = await getSafetyVideosJson();
      const item = normalizeSafetyVideo({
        id: message?.message_id ? String(message.message_id) : `bale-${Date.now()}`,
        title: text.replace(urlMatch[0], '').trim() || 'ویدیوی ایمنی',
        videoUrl: '',
        embedUrl: urlMatch[0],
        thumbnailUrl: '',
        channelName: 'هندبوک توزیع',
      });
      const next = [item, ...(feed.videos || [])].slice(0, 50);
      await writeSafetyVideosFeed(next);
    }
    return res.status(200).json({ ok: true });
  } catch (error) {
    return next(error);
  }
}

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

export async function getSafetyVideoLikeHandler(req, res, next) {
  try {
    const state = await getSafetyVideoLikeState(req.user?.id, req.params.id);
    return ok(res, state);
  } catch (error) {
    return next(error);
  }
}

export async function setSafetyVideoLikeHandler(req, res, next) {
  try {
    const state = await setSafetyVideoLike(req.user?.id, req.params.id, req.body?.liked);
    return ok(res, state);
  } catch (error) {
    return next(error);
  }
}

export async function listSafetyVideoCommentsHandler(req, res, next) {
  try {
    const comments = await listSafetyVideoComments(req.params.id);
    return ok(res, comments);
  } catch (error) {
    return next(error);
  }
}

export async function addSafetyVideoCommentHandler(req, res, next) {
  try {
    const comment = await addSafetyVideoComment(req.user?.id, req.params.id, req.body || {});
    return ok(res, comment);
  } catch (error) {
    return next(error);
  }
}
