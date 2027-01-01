import rateLimit from 'express-rate-limit';
import { HybridRateLimitStore } from './rate-limit.store.js';
import { incrementRateLimitCounter, decrementRateLimitCounter, resetRateLimitCounter } from '../services/cache/redis-cache.js';

function jsonLimiter({ name, windowMs, max, message, keyGenerator, requireShared = false }) {
  const store = new HybridRateLimitStore(
    name,
    {
      increment: incrementRateLimitCounter,
      decrement: decrementRateLimitCounter,
      reset: resetRateLimitCounter,
    },
    { requireShared }
  );
  return rateLimit({
    store,
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, code: 'RATE_LIMITED', message },
    ...(keyGenerator ? { keyGenerator } : {}),
  });
}

const globalLimiter = jsonLimiter({
  name: 'global',
  windowMs: 15 * 60 * 1000, // 15 minutes
  // Mobile users share carrier NAT addresses, so this is a per-IP abuse guard,
  // not a per-user quota. Tune with the load test in tests/load/search.js.
  max: Number(process.env.RATE_LIMIT_GLOBAL_MAX) || 3000,
  message: 'تعداد درخواست‌ها بیش از حد مجاز است؛ کمی بعد دوباره تلاش کنید',
});

// Credential attempts (login/register/password change).
//
// Mobile subscribers share carrier NAT addresses, so a per-IP budget of 10 per
// 15 minutes locked out users who had only opened the app a few times.
// Brute force is still bounded per account by AUTH.MAX_FAILED (account lock),
// and this limit keeps its role of stopping bulk abuse.
// Key by server-observed IP and path only. Never include body identifiers or
// installation ids: the client controls them, so including them lets an
// attacker skip the limit by changing the value on every request.
function authKey(req) {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  return `${ip}:${req.path || ''}`;
}

const authLimiter = jsonLimiter({
  name: 'auth',
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 30, // limit each IP to 30 credential requests per windowMs
  message: 'تعداد تلاش‌های ورود بیش از حد مجاز است؛ چند دقیقه بعد دوباره امتحان کنید',
  keyGenerator: authKey,
  requireShared: process.env.NODE_ENV === 'production',
});

// Session rotation (refresh/logout). Every app start refreshes the session, so
// this traffic must not consume the credential budget above.
const sessionLimiter = jsonLimiter({
  name: 'session',
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 120,
  message: 'تعداد درخواست‌های نشست بیش از حد مجاز است؛ چند دقیقه بعد دوباره تلاش کنید',
});

const ocrLimiter = jsonLimiter({
  name: 'ocr',
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'تعداد درخواست‌های تشخیص تصویر بیش از حد مجاز است',
});

const searchLimiter = jsonLimiter({
  name: 'search',
  windowMs: 60 * 1000,
  max: 90,
  message: 'تعداد جستجوها بیش از حد مجاز است',
});

const paymentLimiter = jsonLimiter({
  name: 'payment',
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20, // limit each IP to 20 requests per windowMs
  message: 'تعداد درخواست‌های پرداخت بیش از حد مجاز است؛ کمی بعد دوباره تلاش کنید',
});

// User-submitted safety messages that reach a human on Bale; keep this small.
const safetyLimiter = jsonLimiter({
  name: 'safety',
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'تعداد پیام‌های ارسالی بیش از حد مجاز است؛ چند دقیقه بعد دوباره تلاش کنید',
});

// Seller product writes (create/update/soft-delete) are low-frequency admin-like actions.
const sellerProductWriteLimiter = jsonLimiter({
  name: 'market-seller-products',
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: 'تعداد تغییرات محصول بیش از حد مجاز است؛ چند دقیقه بعد دوباره تلاش کنید',
});

// Chat limits are per authenticated user, not per IP: many users share one NAT.
function chatUserKey(req) {
  const id = req.user?.id;
  return id ? `user:${id}` : `socket:${req.socket?.remoteAddress || 'unknown'}`;
}

// In production the chat limiters must share counters through Redis. If Redis
// is unavailable they fail with 503 instead of silently falling back to a
// per-replica in-memory counter. Development keeps the local fallback.
const chatLimiterRequiresRedis = process.env.NODE_ENV === 'production';

// Sending/editing/deleting chat messages (public and project chats).
const chatMessageLimiter = jsonLimiter({
  name: 'chat-message',
  windowMs: 60 * 1000,
  max: 60,
  message: 'تعداد پیام‌های ارسالی بیش از حد مجاز است؛ کمی بعد دوباره تلاش کنید',
  keyGenerator: chatUserKey,
  requireShared: chatLimiterRequiresRedis,
});

// Chat attachment uploads (images, PDF, Word).
const chatUploadLimiter = jsonLimiter({
  name: 'chat-upload',
  windowMs: 5 * 60 * 1000,
  max: 30,
  message: 'تعداد بارگذاری فایل بیش از حد مجاز است؛ کمی بعد دوباره تلاش کنید',
  keyGenerator: chatUserKey,
  requireShared: chatLimiterRequiresRedis,
});

// Pending-login list/status are polled by the web fallback every few seconds.
// They get their own user/IP-scoped budget so polling does not consume the
// credential-attempt budget. Production reads shared Redis counters so all
// replicas enforce the same limit.
function pendingLoginUserKey(req) {
  if (req.user?.id) return `user:${req.user.id}`;
  return `ip:${req.ip || req.socket?.remoteAddress || 'unknown'}`;
}

const pendingLoginLimiter = jsonLimiter({
  name: 'pending-logins',
  windowMs: 60 * 1000,
  max: Number(process.env.RATE_LIMIT_PENDING_LOGIN_MAX) || 60,
  message: 'تعداد درخواست‌های ورود بیش از حد مجاز است؛ کمی بعد دوباره تلاش کنید',
  keyGenerator: pendingLoginUserKey,
  requireShared: process.env.NODE_ENV === 'production',
});

const pendingLoginStatusLimiter = jsonLimiter({
  name: 'pending-login-status',
  windowMs: 60 * 1000,
  max: Number(process.env.RATE_LIMIT_PENDING_STATUS_MAX) || 90,
  message: 'تعداد بررسی وضعیت ورود بیش از حد مجاز است؛ کمی بعد دوباره تلاش کنید',
  keyGenerator: (req) => `${pendingLoginUserKey(req)}:${req.query?.pending_login_id || req.query?.pendingLoginId || ''}`,
  requireShared: process.env.NODE_ENV === 'production',
});

export {
  authKey,
  globalLimiter,
  authLimiter,
  sessionLimiter,
  paymentLimiter,
  searchLimiter,
  ocrLimiter,
  safetyLimiter,
  sellerProductWriteLimiter,
  chatMessageLimiter,
  chatUploadLimiter,
  pendingLoginLimiter,
  pendingLoginStatusLimiter,
};
