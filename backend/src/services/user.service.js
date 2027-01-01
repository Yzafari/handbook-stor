import prisma from '../config/database.js';
import { deleteCachedJson } from './cache/redis-cache.js';
import { AppError } from '../utils/response.util.js';
import { encrypt, decrypt, hashPhone } from '../utils/hash.util.js';
import { toPublicSubscription } from './subscription.service.js';
import { PaymentStatus, SubscriptionStatus } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { hashSecurityAnswer } from '../utils/securityAnswer.util.js';
import fs from 'fs';
import path from 'path';
import { UPLOADS_DIR } from '../config/paths.js';

const UPLOADS_ROOT = UPLOADS_DIR;

export async function getMe(userId) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError(404, 'NOT_FOUND', 'کاربر یافت نشد');

  let phone = null;
  if (user.phoneEncrypted) {
    try {
      phone = decrypt(user.phoneEncrypted);
    } catch (e) {
      phone = null;
    }
  }

  // The Prisma column is `password`, not `passwordHash`. Destructuring
  // `passwordHash` (which does not exist) stripped nothing and leaked the real
  // bcrypt hash in the response. Strip the real column plus the other internal
  // auth fields that the client has no use for.
  const { password, phoneEncrypted, failedLoginCount, lockedUntil, tokenVersion, securityAnswerHash, securityAnswerAttempts, securityAnswerLockedUntil, ...publicUser } = user;
  return { ...publicUser, fullName: publicUser.name, phone };
}

export async function updateMe(userId, data) {
  const existing = await prisma.user.findUnique({ where: { id: userId } });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'کاربر یافت نشد');

  const updateData = {};

  // The Prisma column is `name`. The API accepts `fullName` (used by the
  // register form) and `name`; writing `fullName` straight to Prisma throws
  // "Unknown argument" and turned PATCH /me into a 500.
  const name = data.fullName ?? data.name;
  if (name !== undefined) updateData.name = name;
  if (data.phone !== undefined) {
    updateData.phoneEncrypted = data.phone ? encrypt(data.phone) : null;
    updateData.phoneHash = data.phone ? hashPhone(data.phone) : null;
  }
  if (data.jobRole !== undefined) { updateData.jobRole = data.jobRole; if (data.jobRole !== existing.jobRole) updateData.tokenVersion = { increment: 1 }; }
  if (data.province !== undefined) updateData.province = data.province;
  if (data.chatAlias !== undefined) {
    updateData.chatAlias = data.chatAlias ? data.chatAlias : null;
  }
  if (data.securityQuestion !== undefined) {
    updateData.securityQuestion = data.securityQuestion ? String(data.securityQuestion).trim() : null;
  }
  if (data.securityAnswer !== undefined) {
    updateData.securityAnswerHash = data.securityAnswer ? hashSecurityAnswer(data.securityAnswer) : null;
    updateData.securityAnswerAttempts = 0;
    updateData.securityAnswerLockedUntil = null;
  }

  if (Object.keys(updateData).length === 0) {
    return getMe(userId);
  }

  let updatedUser;
  try {
    updatedUser = await prisma.user.update({
      where: { id: userId },
      data: updateData,
    });
  } catch (error) {
    if (error?.code === 'P2002') {
      throw new AppError(409, 'CHAT_ALIAS_TAKEN', 'این نام اختصاری قبلاً توسط کاربر دیگری ثبت شده است');
    }
    throw error;
  }
  await deleteCachedJson(`auth:user:${userId}`);

  return getMe(updatedUser.id);
}

export async function saveAvatar(userId, file) {
  if (!file) throw new AppError(400, 'VALIDATION_ERROR', 'فایلی ارسال نشده است');

  const uploadsRoot = path.resolve(UPLOADS_ROOT);
  const sourcePath = path.resolve(file.path);

  // Reject symlinks and non-regular files. `open()` follows symlinks, so a
  // symlinked upload path could otherwise be renamed into UPLOADS_DIR and then
  // served by express.static as the symlink target.
  const sourceStat = await fs.promises.lstat(sourcePath).catch(() => null);
  if (!sourceStat || !sourceStat.isFile()) {
    await fs.promises.unlink(sourcePath).catch(() => {});
    throw new AppError(400, 'INVALID_FILE', 'فایل ارسالی معتبر نیست');
  }

  // Validate the real content type from the file header. The client-supplied
  // `file.mimetype` is untrusted, so the magic bytes are the source of truth.
  const signatures = {
    'image/jpeg': { ext: '.jpg', test: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
    'image/png': { ext: '.png', test: (b) => b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) },
    'image/webp': { ext: '.webp', test: (b) => b.length >= 12 && b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' },
    'image/gif': { ext: '.gif', test: (b) => b.length >= 6 && ['GIF87a', 'GIF89a'].includes(b.subarray(0, 6).toString()) },
  };

  let detectedType = null;
  try {
    const handle = await fs.promises.open(sourcePath, 'r');
    try {
      const header = Buffer.alloc(12);
      const { bytesRead } = await handle.read(header, 0, header.length, 0);
      const slice = header.subarray(0, bytesRead);
      for (const [type, def] of Object.entries(signatures)) {
        if (def.test(slice)) { detectedType = type; break; }
      }
    } finally {
      await handle.close();
    }
  } catch {
    detectedType = null;
  }

  if (!detectedType) {
    await fs.promises.unlink(sourcePath).catch(() => {});
    throw new AppError(415, 'INVALID_FILE_CONTENT', 'محتوای فایل با فرمت تصویر اعلام‌شده مطابقت ندارد');
  }

  const oldUser = await prisma.user.findUnique({ where: { id: userId } });
  if (!oldUser) {
    await fs.promises.unlink(sourcePath).catch(() => {});
    throw new AppError(404, 'NOT_FOUND', 'کاربر یافت نشد');
  }

  // Store the avatar under a server-generated name with the extension that
  // matches the validated content. This prevents a polyglot upload (valid
  // image header followed by HTML/JS) from being served as text/html by the
  // static handler, and it keeps every stored path inside UPLOADS_DIR.
  const safeName = `${randomUUID()}${signatures[detectedType].ext}`;
  const safePath = path.join(uploadsRoot, safeName);

  try {
    if (sourcePath !== safePath) {
      try {
        await fs.promises.rename(sourcePath, safePath);
      } catch (error) {
        if (error?.code === 'EXDEV') {
          await fs.promises.copyFile(sourcePath, safePath);
          await fs.promises.unlink(sourcePath).catch(() => {});
        } else {
          throw error;
        }
      }
    }
  } catch (error) {
    await fs.promises.unlink(sourcePath).catch(() => {});
    throw error;
  }

  // Keep the multer file object consistent for any caller that inspects it.
  file.filename = safeName;
  file.path = safePath;

  const avatarUrl = `/uploads/${safeName}`;
  let user;
  try {
    user = await prisma.user.update({ where: { id: userId }, data: { avatarUrl } });
  } catch (error) {
    await fs.promises.unlink(safePath).catch(() => {});
    throw error;
  }

  // Update the DB reference first. A failed DB write must never delete the
  // currently referenced avatar. Only remove a basename inside the configured
  // upload directory; never follow a stored URL as a filesystem path.
  if (oldUser.avatarUrl) {
    const oldName = path.basename(oldUser.avatarUrl);
    const oldPath = path.resolve(uploadsRoot, oldName);
    if (oldPath.startsWith(uploadsRoot + path.sep) && oldPath !== safePath && fs.existsSync(oldPath)) {
      await fs.promises.unlink(oldPath).catch(() => {});
    }
  }

  return { avatarUrl: user.avatarUrl };
}

export async function getDashboard(userId) {
  const now = new Date();

  // ۱. اشتراک فعال (اصلاح شد با SubscriptionStatus.ACTIVE)
  const subscription = await prisma.subscription.findFirst({
    where: {
      userId,
      status: SubscriptionStatus.ACTIVE,
      OR: [
        { expiresAt: { gt: now } },
        { expiresAt: null, endDate: { gt: now } },
      ],
    },
    include: { plan: true },
  });

  // ۲. آمار پرداخت‌ها (اصلاح شد با PaymentStatus.SUCCESS)
  const [paymentCount, paymentAmounts, unknownAmountPayments, unreadNotifications] = await Promise.all([
    prisma.payment.count({ where: { userId, status: PaymentStatus.SUCCESS } }),
    prisma.payment.aggregate({ where: { userId, status: PaymentStatus.SUCCESS }, _sum: { amountToman: true } }),
    prisma.payment.count({ where: { userId, status: PaymentStatus.SUCCESS, amountToman: null } }),
    prisma.notification.count({ where: { userId, isRead: false } }),
  ]);
  const totalPayments = paymentCount;
  // Historical payments with an unknown currency unit are intentionally excluded.
  const totalSpentToman = paymentAmounts._sum.amountToman ?? 0;

  const publicSubscription = subscription ? toPublicSubscription(subscription) : null;

  return {
    subscription: publicSubscription,
    stats: {
      totalPayments,
      totalSpentToman,
      unknownAmountPayments,
      daysRemaining: subscription ? Math.max(0, Math.ceil((new Date(subscription.expiresAt ?? subscription.endDate) - now) / (1000 * 60 * 60 * 24))) : 0
    },
    unreadNotifications,
  };
}


export async function listPayments(userId, page = 1, limit = 10) {
  const skip = (page - 1) * limit;

  const [payments, total] = await Promise.all([
    prisma.payment.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      include: { plan: true },
    }),
    prisma.payment.count({ where: { userId } }),
  ]);

  const data = payments.map((p) => ({
    id: p.id,
    planId: p.planId,
    planName: p.plan?.name ?? null,
    amountToman: p.amountToman,
    status: p.status,
    refId: p.refId,
    cardPanMasked: p.cardPanMasked,
    createdAt: p.createdAt,
    verifiedAt: p.verifiedAt,
  }));

  return { data, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export async function listNotifications(userId, page = 1, limit = 10) {
  const skip = (page - 1) * limit;

  const [notifications, total, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.notification.count({ where: { userId } }),
    prisma.notification.count({ where: { userId, isRead: false } }),
  ]);

  // Keep `readAt` and `isRead` in sync for older clients.
  const data = notifications.map((item) => ({
    ...item,
    isRead: item.isRead || Boolean(item.readAt),
  }));

  return { data, meta: { page, limit, total, totalPages: Math.ceil(total / limit), unreadCount } };
}

export async function markNotificationRead(userId, notificationId) {
  const id = Number(notificationId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'شناسه اعلان نامعتبر است');
  }

  const notification = await prisma.notification.findFirst({
    where: { id, userId },
  });

  if (!notification) throw new AppError(404, 'NOT_FOUND', 'اعلان یافت نشد');

  let updatedCount = 0;
  let readAt = notification.readAt ?? new Date();
  if (!notification.isRead && !notification.readAt) {
    readAt = new Date();
    const updated = await prisma.notification.updateMany({
      where: { id, userId, isRead: false },
      data: { isRead: true, readAt },
    });
    updatedCount = updated.count;
  } else if (!notification.isRead && notification.readAt) {
    await prisma.notification.updateMany({
      where: { id, userId },
      data: { isRead: true },
    });
    updatedCount = 1;
    readAt = notification.readAt;
  }

  const fresh = await prisma.notification.findFirst({ where: { id, userId } });
  if (updatedCount > 0) {
    try {
      const { publishToUser } = await import('./realtime.service.js');
      publishToUser(userId, 'notification.read', { id, readAt: fresh?.readAt ?? readAt });
    } catch { /* realtime optional */ }
  }

  const unreadCount = await prisma.notification.count({ where: { userId, isRead: false } });
  const result = fresh ?? notification;
  return { ...result, isRead: true, readAt: result.readAt ?? readAt, unreadCount };
}

function encodeNotificationCursor(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function decodeNotificationCursor(cursor) {
  if (!cursor) return null;
  try {
    const value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (!value || typeof value.updatedAt !== 'string' || !Number.isInteger(value.id)) throw new Error('invalid');
    const date = new Date(value.updatedAt);
    if (Number.isNaN(date.getTime())) throw new Error('invalid');
    return { updatedAt: date, id: value.id };
  } catch {
    throw new AppError(400, 'INVALID_NOTIFICATION_CURSOR', 'نشانگر اعلان معتبر نیست');
  }
}

const NOTIFICATION_SELECT = {
  id: true, userId: true, title: true, body: true, type: true, targetType: true, targetId: true, metadata: true, link: true, isRead: true,
  readAt: true, createdAt: true, updatedAt: true, campaignId: true, subscriptionId: true,
};

// Dedicated delta endpoint for offline recovery. Notification is not part of the
// generic Sync module: the server owns inbox rows and read state.
export async function listNotificationChanges(userId, cursor, limit = 100) {
  const decoded = decodeNotificationCursor(cursor);
  const where = {
    userId,
    ...(decoded ? {
      OR: [
        { updatedAt: { gt: decoded.updatedAt } },
        { updatedAt: decoded.updatedAt, id: { gt: decoded.id } },
      ],
    } : {}),
  };
  const rows = await prisma.notification.findMany({
    where,
    orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
    take: limit + 1,
    select: NOTIFICATION_SELECT,
  });
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items.at(-1);
  return {
    items,
    nextCursor: last ? encodeNotificationCursor({ updatedAt: last.updatedAt.toISOString(), id: last.id }) : (cursor ?? null),
    hasMore,
  };
}

export async function markNotificationsRead(userId, { ids, all } = {}) {
  const readAt = new Date();
  if (all === true) {
    const result = await prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true, readAt },
    });
    if (result.count > 0) {
      try {
        const { publishToUser } = await import('./realtime.service.js');
        publishToUser(userId, 'notification.read', { all: true, readAt });
      } catch { /* realtime optional */ }
    }
    return { updated: result.count, all: true, readAt, unreadCount: 0 };
  }

  const uniqueIds = [...new Set((ids || []).map(Number).filter((id) => Number.isInteger(id) && id > 0))];
  if (!uniqueIds.length) throw new AppError(400, 'VALIDATION_ERROR', 'شناسه اعلان معتبر نیست');
  const result = await prisma.notification.updateMany({
    where: { userId, id: { in: uniqueIds }, isRead: false },
    data: { isRead: true, readAt },
  });
  const changed = await prisma.notification.findMany({
    where: { userId, id: { in: uniqueIds }, isRead: true },
    select: { id: true },
  });
  const changedIds = changed.map((item) => item.id);
  if (changedIds.length) {
    try {
      const { publishToUser } = await import('./realtime.service.js');
      publishToUser(userId, 'notification.read', { ids: changedIds, readAt });
    } catch { /* realtime optional */ }
  }
  const unreadCount = await prisma.notification.count({ where: { userId, isRead: false } });
  return { updated: result.count, ids: changedIds, readAt, unreadCount };
}

// Evidence-only receipts. APP_RECEIVED and OPENED are recorded only when the
// authenticated device actually reports them; readAt stays user-level.
export async function recordNotificationReceipts(userId, deviceId, events = []) {
  const device = await prisma.device.findFirst({ where: { id: deviceId, userId }, select: { id: true } });
  if (!device) throw new AppError(404, 'NOT_FOUND', 'دستگاه یافت نشد');

  let accepted = 0;
  let skipped = 0;
  const now = new Date();
  for (const event of events) {
    const delivery = await prisma.notificationDelivery.findFirst({
      where: { notificationId: event.notificationId, deviceId: device.id, notification: { userId } },
      select: { id: true },
    });
    if (!delivery) { skipped += 1; continue; }
    const field = event.type === 'APP_RECEIVED' ? 'appReceivedAt' : 'openedAt';
    const result = await prisma.notificationDelivery.updateMany({
      where: { id: delivery.id, [field]: null },
      data: { [field]: now },
    });
    if (result.count > 0) accepted += 1;
    else skipped += 1;
  }
  return { accepted, skipped };
}
