import { env } from '../config/env.js';
import { AppError } from '../utils/response.util.js';

/**
 * ارسال پیام به بله از طریق Bot API.
 *
 * توکن ربات فقط روی سرور خوانده می‌شود و هرگز به اپلیکیشن نمی‌رسد. کاربر اپلیکیشن
 * فقط فرم را پر می‌کند؛ این سرویس پیام را به صورت PV برای اکانت مقصد می‌فرستد.
 */

const BALE_TIMEOUT_MS = 15000;
/** سقف متن پیام در بله ۴۰۹۶ نویسه است؛ کمی کمتر می‌گیریم تا قالب‌بندی هم جا شود. */
const MAX_MESSAGE_LENGTH = 3800;

function baseUrl() {
  return (env.BALE_API_BASE_URL || 'https://tapi.bale.ai').replace(/\/+$/, '');
}

/**
 * متن نهایی پیام بله را می‌سازد تا مشخص باشد پیام از طرف چه کسی است.
 */
export function buildBaleSafetyMessage({ authorName, location, text, videoUrl }) {
  const lines = [
    '📥 پیام جدید از اپلیکیشن ایمنی',
    `👤 نام کاربر: ${authorName || 'ثبت نشده'}`,
    `📍 محل: ${location || 'ثبت نشده'}`,
  ];

  if (videoUrl) lines.push(`🎥 ویدیو: ${videoUrl}`);

  lines.push(`📝 متن پیام: ${text}`);

  const message = lines.join('\n').trim();
  return message.length > MAX_MESSAGE_LENGTH ? `${message.slice(0, MAX_MESSAGE_LENGTH - 1)}…` : message;
}

/**
 * پیام ایمنی را به صورت PV برای اکانت مقصد در بله می‌فرستد.
 * در نبود توکن، خطای 503 برمی‌گرداند تا تنظیم نشدن سرور پنهان نماند.
 */
export async function sendSafetyMessageToBale({ authorName, location, text, videoUrl }) {
  const token = env.BALE_BOT_TOKEN;
  if (!token) {
    throw new AppError(503, 'BALE_NOT_CONFIGURED', 'ارسال پیام به بله روی سرور تنظیم نشده است');
  }

  const payload = {
    chat_id: env.BALE_TARGET_CHAT_ID,
    text: buildBaleSafetyMessage({ authorName, location, text, videoUrl }),
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BALE_TIMEOUT_MS);

  let response;
  try {
    response = await fetch(`${baseUrl()}/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (error) {
    clearTimeout(timer);
    const timedOut = error?.name === 'AbortError';
    throw new AppError(
      502,
      timedOut ? 'BALE_TIMEOUT' : 'BALE_UNREACHABLE',
      timedOut ? 'پاسخ بله دیر رسید؛ دوباره تلاش کنید' : 'ارتباط با بله برقرار نشد',
    );
  }
  clearTimeout(timer);

  let body = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok || body?.ok === false) {
    throw new AppError(
      502,
      'BALE_SEND_FAILED',
      'ارسال پیام به بله انجام نشد',
      body?.description ? { bale: body.description } : undefined,
    );
  }

  return { sent: true, messageId: body?.result?.message_id ?? null };
}

/**
 * Low-level helper: POST to a Bale Bot API method (Telegram-compatible).
 */
export async function baleApi(method, payload = {}, options = {}) {
  const token = env.BALE_BOT_TOKEN;
  if (!token) {
    throw new AppError(503, 'BALE_NOT_CONFIGURED', 'ارسال پیام به بله روی سرور تنظیم نشده است');
  }
  const baseUrl = (env.BALE_API_BASE_URL || 'https://tapi.bale.ai').replace(/\/+$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs || 15000);
  let response;
  try {
    response = await fetch(`${baseUrl}/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (error) {
    clearTimeout(timer);
    const timedOut = error?.name === 'AbortError';
    throw new AppError(502, timedOut ? 'BALE_TIMEOUT' : 'BALE_UNREACHABLE', timedOut ? 'پاسخ بله دیر رسید' : 'ارتباط با بله برقرار نشد');
  }
  clearTimeout(timer);
  let body = null;
  try { body = await response.json(); } catch { body = null; }
  if (!response.ok || body?.ok === false) {
    throw new AppError(502, 'BALE_API_FAILED', body?.description || 'خطای API بله', body?.description ? { bale: body.description } : undefined);
  }
  return body?.result ?? body;
}

export async function getUpdates(offset, limit = 100) {
  return baleApi('getUpdates', { offset, limit });
}

export async function sendVideo(chatId, videoUrl, options = {}) {
  return baleApi('sendVideo', {
    chat_id: chatId ?? env.BALE_TARGET_CHAT_ID,
    video: videoUrl,
    caption: options.caption,
    duration: options.duration,
    width: options.width,
    height: options.height,
  });
}

export async function sendDocument(chatId, documentUrl, options = {}) {
  return baleApi('sendDocument', {
    chat_id: chatId ?? env.BALE_TARGET_CHAT_ID,
    document: documentUrl,
    caption: options.caption,
  });
}

export async function setWebhook(url, secretToken) {
  return baleApi('setWebhook', { url, secret_token: secretToken });
}

export async function deleteWebhook() {
  return baleApi('deleteWebhook', {});
}
