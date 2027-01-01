import prisma from '../config/database.js';
import { AppError } from '../utils/response.util.js';
import { encrypt, hashPassword } from '../utils/hash.util.js';
import { randomUUID, randomInt } from 'node:crypto';
import { parseUserAgent, buildReadableDevice } from '../utils/user-agent.util.js';
import { logEvent } from './audit.service.js';
import { toPublicPayment } from './payment.service.js';
import { toPublicSubscription, activateSubscription } from './subscription.service.js';
import { deleteCachedJson } from './cache/redis-cache.js';
import { normalizePlanFeatures } from '../config/plan-features.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const PAYMENT_SORT_FIELDS = new Set(['createdAt', 'amountToman', 'status']);
const USER_SORT_FIELDS = new Set(['createdAt', 'name', 'email']);
const SAFETY_MESSAGE_STATUSES = new Set(['PENDING', 'APPROVED', 'REJECTED']);
const safePage = (v, fallback) => Math.max(1, Number.isInteger(Number(v)) ? Number(v) : fallback);
const safeLimit = (v, fallback) => Math.min(100, safePage(v, fallback));
const paginationMeta = (page, limit, total) => ({ page, limit, total, totalPages: Math.ceil(total / limit) });
const toAsciiDigits = (value) => String(value ?? '')
  .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
  .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660));
const ensureSuperAdmin = (actor) => {
  if (actor?.role !== 'SUPER_ADMIN') {
    throw new AppError(403, 'FORBIDDEN', 'این عملیات فقط برای مدیر ارشد مجاز است');
  }
};
const ensureId = (value, label) => {
  if (typeof value !== 'string' || !value.trim() || value.length > 128) {
    throw new AppError(400, 'VALIDATION_ERROR', `${label} نامعتبر است`);
  }
  return value.trim();
};
async function safeLog(payload) {
  try { await logEvent(payload); } catch { /* audit failure must not break the business operation */ }
}

export async function getStats() {
  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * DAY_MS);
  const [totalUsers, activeUsers, newUsersLast30Days, totalPayments, successfulPayments,
    pendingPayments, failedPayments, legacyAmountUnknownCount, revenueAgg, revenueLast30Agg, activeSubscriptions,
    totalPlans, activePlans] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { isActive: true } }),
    prisma.user.count({ where: { createdAt: { gte: thirtyDaysAgo } } }),
    prisma.payment.count(),
    prisma.payment.count({ where: { status: 'SUCCESS' } }),
    prisma.payment.count({ where: { status: 'PENDING' } }),
    prisma.payment.count({ where: { status: 'FAILED' } }),
    prisma.payment.count({ where: { status: 'SUCCESS', amountToman: null } }),
    prisma.payment.aggregate({ where: { status: 'SUCCESS' }, _sum: { amountToman: true } }),
    prisma.payment.aggregate({ where: { status: 'SUCCESS', createdAt: { gte: thirtyDaysAgo } }, _sum: { amountToman: true } }),
    prisma.subscription.count({ where: { status: 'ACTIVE', endDate: { gt: now } } }),
    prisma.plan.count(),
    prisma.plan.count({ where: { isActive: true } }),
  ]);
  return {
    totalUsers, activeUsers, newUsersLast30Days, activeSubscriptions,
    totalRevenueToman: revenueAgg._sum.amountToman ?? 0,
    last30DaysRevenueToman: revenueLast30Agg._sum.amountToman ?? 0,
    successfulPayments, pendingPayments, failedPayments, legacyAmountUnknownCount,
    revenueAmountsIncomplete: legacyAmountUnknownCount > 0,
    users: { total: totalUsers, active: activeUsers, newLast30Days: newUsersLast30Days },
    payments: { total: totalPayments, completed: successfulPayments, pending: pendingPayments, failed: failedPayments, legacyAmountUnknown: legacyAmountUnknownCount },
    revenue: { totalToman: revenueAgg._sum.amountToman ?? 0, last30DaysToman: revenueLast30Agg._sum.amountToman ?? 0 },
    subscriptions: { active: activeSubscriptions }, plans: { total: totalPlans, active: activePlans },
  };
}

const DASHBOARD_SALES_STATUSES = ['PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'COMPLETED'];

export async function getDashboardStats() {
  const now = new Date();
  const [users, stores, sales, subscriptions] = await Promise.all([
    prisma.user.count(),
    prisma.marketStore.count(),
    prisma.marketOrder.count({ where: { status: { in: DASHBOARD_SALES_STATUSES } } }),
    prisma.subscription.count({ where: { status: 'ACTIVE', endDate: { gt: now } } }),
  ]);

  return {
    users: { total: users },
    stores: { total: stores },
    sales: { total: sales },
    subscriptions: { total: subscriptions },
  };
}

export async function getRevenueSeries(filters = {}) {
  const days = Math.min(365, Math.max(1, Number.parseInt(filters.days, 10) || 30));
  const groupBy = ['day', 'week', 'month'].includes(filters.groupBy) ? filters.groupBy : 'day';
  const to = filters.to ? new Date(filters.to) : new Date();
  const from = filters.from ? new Date(filters.from) : new Date(to.getTime() - days * DAY_MS);
  const planId = typeof filters.planId === 'string' && filters.planId ? filters.planId : null;
  const rows = await prisma.$queryRaw`
    SELECT date_trunc(${groupBy}, "createdAt") AS bucket,
           COALESCE(SUM("amountToman"), 0)::bigint AS revenue,
           COUNT("amountToman")::int AS count,
           COUNT(*) FILTER (WHERE "amountToman" IS NULL)::int AS unknown_amount_count
    FROM "Payment"
    WHERE "status" = 'SUCCESS' AND "createdAt" >= ${from} AND "createdAt" <= ${to}
      AND (${planId}::text IS NULL OR "planId" = ${planId})
    GROUP BY bucket ORDER BY bucket ASC`;
  return { range: { from, to, days, groupBy, planId }, items: rows.map(r => ({ date: r.bucket, revenueToman: Number(r.revenue), count: Number(r.count), unknownAmountCount: Number(r.unknown_amount_count) })) };
}

export async function listUsers(filters = {}) {
  const page = safePage(filters.page, 1); const limit = safeLimit(filters.limit, 10);
  const requestedSort = filters.sortBy === 'fullName' ? 'name' : filters.sortBy;
  const sortBy = USER_SORT_FIELDS.has(requestedSort) ? requestedSort : 'createdAt';
  const sortOrder = filters.sortOrder === 'asc' ? 'asc' : 'desc';
  const where = {};
  if (filters.role) where.role = filters.role;
  if (filters.isActive !== undefined) where.isActive = filters.isActive;
  if (filters.search) {
    const search = toAsciiDigits(String(filters.search).trim());
    where.OR = [
      { email: { contains: search, mode: 'insensitive' } },
      { name: { contains: search, mode: 'insensitive' } },
      { phoneNumber: { contains: search, mode: 'insensitive' } },
    ];
  }
  const [items, total] = await Promise.all([
    prisma.user.findMany({ where, orderBy: { [sortBy]: sortOrder }, skip: (page - 1) * limit, take: limit,
      select: { id: true, email: true, name: true, phoneNumber: true, role: true, jobRole: true, province: true, isActive: true, lastLoginAt: true, createdAt: true, updatedAt: true } }),
    prisma.user.count({ where }),
  ]);
  return { items: items.map(u => ({ ...u, fullName: u.name })), meta: paginationMeta(page, limit, total) };
}

export async function getUserDetail(userId, actor = null) {
  const id = ensureId(userId, 'شناسه کاربر');
  const isSuper = actor?.role === 'SUPER_ADMIN';
  const user = await prisma.user.findUnique({ where: { id }, select: {
    id: true, email: true, phoneNumber: true, name: true, role: true, jobRole: true, province: true, isActive: true, avatarUrl: true,
    password: isSuper,
    lastLoginAt: true, failedLoginCount: true, lockedUntil: true, createdAt: true, updatedAt: true,
  } });
  if (!user) throw new AppError(404, 'NOT_FOUND', 'کاربر یافت نشد');
  const [subscriptions, payments, logs] = await Promise.all([
    prisma.subscription.findMany({ where: { userId: id }, orderBy: { endDate: 'desc' }, include: { plan: true } }),
    prisma.payment.findMany({ where: { userId: id }, orderBy: { createdAt: 'desc' }, take: 20, include: { plan: true } }),
    prisma.adminLog.findMany({ where: { adminId: id }, orderBy: { createdAt: 'desc' }, take: 20 }),
  ]);
  const subscription = subscriptions[0] ?? null;
  return {
    user: { ...user, fullName: user.name, phone: user.phoneNumber },
    subscription: subscription ? toPublicSubscription(subscription) : null,
    subscriptions: subscriptions.map(toPublicSubscription),
    recentPayments: payments.map(toPublicPayment),
    recentAuditLogs: logs,
  };
}

export async function updateUser({ id: userId, actor, body = {}, req } = {}) {
  const id = ensureId(userId, 'شناسه کاربر');
  if (actor?.id === id) throw new AppError(400, 'SELF_MODIFICATION_BLOCKED', 'مدیر نمی‌تواند حساب خودش را از این مسیر تغییر دهد');
  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'کاربر یافت نشد');
  if (existing.role === 'SUPER_ADMIN' && actor?.role !== 'SUPER_ADMIN') throw new AppError(403, 'FORBIDDEN', 'تغییر مدیر ارشد مجاز نیست');
  const data = {};
  if (body.fullName !== undefined) data.name = body.fullName;
  if (body.email !== undefined && body.email !== existing.email) {
    const conflict = await prisma.user.findUnique({ where: { email: body.email } });
    if (conflict) throw new AppError(409, 'CONFLICT', 'این ایمیل قبلا ثبت شده است');
    data.email = body.email;
  }
  if (body.phone !== undefined) data.phoneEncrypted = body.phone ? encrypt(body.phone) : null;
  if (body.jobRole !== undefined) data.jobRole = body.jobRole;
  if (body.province !== undefined) data.province = body.province;
  if (body.role !== undefined) {
    if (actor?.role !== 'SUPER_ADMIN' && body.role !== existing.role) throw new AppError(403, 'FORBIDDEN', 'تغییر نقش فقط برای مدیر ارشد مجاز است');
    data.role = body.role;
  }
  if (body.isActive !== undefined) data.isActive = body.isActive;
  if (!Object.keys(data).length) throw new AppError(400, 'VALIDATION_ERROR', 'هیچ فیلدی برای به‌روزرسانی ارسال نشده است');
  const securityChanged = (body.role !== undefined && body.role !== existing.role)
    || (body.isActive !== undefined && body.isActive !== existing.isActive)
    || (body.jobRole !== undefined && body.jobRole !== existing.jobRole);
  if (securityChanged) data.tokenVersion = { increment: 1 };
  const updated = await prisma.$transaction(async tx => {
    const result = await tx.user.update({ where: { id }, data, select: { id: true, email: true, name: true, role: true, jobRole: true, province: true, isActive: true, avatarUrl: true, lastLoginAt: true, createdAt: true, updatedAt: true } });
    if (body.isActive === false || (body.role && body.role !== existing.role)) {
      await tx.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    return result;
  });
  await deleteCachedJson(`auth:user:${id}`);
  await safeLog({ userId: actor?.id, action: 'ADMIN_USER_UPDATED', entity: 'User', entityId: id, req, metadata: { fields: Object.keys(data) } });
  return { ...updated, fullName: updated.name };
}

const SUBSCRIPTION_CODE_PATTERN = /^\d{9,20}$/;

function normalizeSubscriptionCode(value) {
  const code = typeof value === 'string' ? value.trim() : '';
  if (!SUBSCRIPTION_CODE_PATTERN.test(code)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'شناسه اشتراک باید فقط رقم و بین ۹ تا ۲۰ رقم باشد');
  }
  return code;
}

export async function checkSubscriptionCode({ code, excludeId } = {}) {
  const normalized = normalizeSubscriptionCode(code);
  const excluded = excludeId ? String(excludeId) : null;

  const history = await prisma.subscriptionCodeHistory.findUnique({
    where: { code: normalized },
    select: { subscriptionId: true },
  });
  if (history) {
    // A released code (no current holder) is never available again.
    const available = Boolean(excluded && history.subscriptionId === excluded);
    return { code: normalized, available };
  }

  const conflict = await prisma.subscription.findFirst({
    where: { subscriptionCode: normalized, ...(excluded ? { id: { not: excluded } } : {}) },
    select: { id: true },
  });
  return { code: normalized, available: !conflict };
}

// Manual code change: only subscriptionCode is written; expiry fields stay untouched.
// The code registry keeps the previous code forever, so it can never be reissued.
export async function updateSubscriptionCode({ id: subscriptionId, body = {}, actor, req } = {}) {
  if (actor?.role !== 'SUPER_ADMIN') {
    throw new AppError(403, 'FORBIDDEN', 'تغییر شناسه اشتراک فقط برای مدیر ارشد مجاز است');
  }
  const id = ensureId(subscriptionId, 'شناسه اشتراک');
  const newCode = normalizeSubscriptionCode(body.subscriptionCode ?? body.code);

  const existing = await prisma.subscription.findUnique({ where: { id }, include: { plan: true } });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'اشتراک یافت نشد');

  if (existing.subscriptionCode === newCode) {
    return toPublicSubscription(existing);
  }

  let updated;
  try {
    updated = await prisma.$transaction(async (tx) => {
      const reserved = await tx.$queryRaw`
        INSERT INTO "SubscriptionCodeHistory" ("code", "subscriptionId", "issuedAt")
        VALUES (${newCode}, ${id}, NOW())
        ON CONFLICT ("code") DO NOTHING
        RETURNING "code"
      `;
      if (!reserved?.length) {
        throw new AppError(409, 'DUPLICATE_SUBSCRIPTION_CODE', 'این شناسه اشتراک قبلاً ثبت شده است');
      }
      const result = await tx.subscription.update({
        where: { id },
        data: { subscriptionCode: newCode },
        include: { plan: true },
      });
      if (existing.subscriptionCode) {
        await tx.subscriptionCodeHistory.updateMany({
          where: { code: existing.subscriptionCode },
          data: { subscriptionId: null },
        });
      }
      return result;
    });
  } catch (error) {
    if (error?.code === 'P2002') {
      throw new AppError(409, 'DUPLICATE_SUBSCRIPTION_CODE', 'این شناسه اشتراک قبلاً ثبت شده است');
    }
    throw error;
  }

  await safeLog({
    userId: actor?.id,
    action: 'ADMIN_SUBSCRIPTION_CODE_CHANGED',
    entity: 'Subscription',
    entityId: id,
    req,
    metadata: { subscriptionId: id, previousCode: existing.subscriptionCode ?? null, newCode },
  });

  return toPublicSubscription(updated);
}

// Activates a gift subscription without any payment record.
export async function grantGiftSubscription({ body = {}, actor, req } = {}) {
  if (actor?.role !== 'SUPER_ADMIN') {
    throw new AppError(403, 'FORBIDDEN', 'فعال‌سازی اشتراک هدیه فقط برای مدیر ارشد مجاز است');
  }
  const userId = ensureId(body.userId, 'شناسه کاربر');
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) throw new AppError(404, 'NOT_FOUND', 'کاربر یافت نشد');

  let plan;
  if (body.planId !== undefined && body.planId !== null && body.planId !== '') {
    plan = await prisma.plan.findUnique({ where: { id: ensureId(body.planId, 'شناسه پلن') } });
  } else {
    plan = await prisma.plan.findFirst({ where: { isActive: true }, orderBy: { price: 'desc' } });
  }
  if (!plan) throw new AppError(404, 'NOT_FOUND', 'پلن یافت نشد');

  const requestedDays = body.durationDays === undefined || body.durationDays === null || body.durationDays === ''
    ? plan.durationDays
    : Number(body.durationDays);
  if (!Number.isInteger(requestedDays) || requestedDays < 1 || requestedDays > 3650) {
    throw new AppError(400, 'VALIDATION_ERROR', 'مدت اشتراک هدیه باید بین ۱ تا ۳۶۵۰ روز باشد');
  }

  const created = await prisma.$transaction((tx) => activateSubscription(tx, {
    userId,
    planId: plan.id,
    durationDays: requestedDays,
    source: 'GIFT',
  }));

  await safeLog({
    userId: actor?.id,
    action: 'ADMIN_GIFT_SUBSCRIPTION_GRANTED',
    entity: 'Subscription',
    entityId: created.id,
    req,
    metadata: { type: 'GIFT', subscriptionId: created.id, userId, planId: plan.id, durationDays: requestedDays, subscriptionCode: created.subscriptionCode ?? null },
  });

  const fresh = await prisma.subscription.findUnique({ where: { id: created.id }, include: { plan: true } });
  return toPublicSubscription(fresh ?? created);
}

export async function listPayments(filters = {}) {
  const page = safePage(filters.page, 1); const limit = safeLimit(filters.limit, 10);
  const sortBy = PAYMENT_SORT_FIELDS.has(filters.sortBy) ? filters.sortBy : 'createdAt';
  const sortOrder = filters.sortOrder === 'asc' ? 'asc' : 'desc';
  const where = {};
  if (filters.status) where.status = filters.status;
  if (filters.search) where.OR = [
    { user: { email: { contains: filters.search, mode: 'insensitive' } } },
    { plan: { name: { contains: filters.search, mode: 'insensitive' } } },
  ];
  if (filters.userId) where.userId = String(filters.userId);
  if (filters.planId) where.planId = String(filters.planId);
  if (filters.from || filters.to) where.createdAt = { ...(filters.from ? { gte: new Date(filters.from) } : {}), ...(filters.to ? { lte: new Date(filters.to) } : {}) };
  if (filters.minAmountToman !== undefined || filters.maxAmountToman !== undefined) where.amountToman = { ...(filters.minAmountToman !== undefined ? { gte: Number(filters.minAmountToman) } : {}), ...(filters.maxAmountToman !== undefined ? { lte: Number(filters.maxAmountToman) } : {}) };
  const [payments, total] = await Promise.all([
    prisma.payment.findMany({ where, orderBy: { [sortBy]: sortOrder }, skip: (page - 1) * limit, take: limit,
      include: { plan: true, user: { select: { id: true, email: true, name: true } } } }),
    prisma.payment.count({ where }),
  ]);
  return { items: payments.map(p => ({ ...toPublicPayment(p), user: { ...p.user, fullName: p.user.name } })), meta: paginationMeta(page, limit, total) };
}

export async function getPaymentDetail(paymentId) {
  const id = ensureId(paymentId, 'شناسه پرداخت');
  const payment = await prisma.payment.findUnique({ where: { id }, include: { plan: true, user: { select: { id: true, email: true, name: true } }, subscription: true } });
  if (!payment) throw new AppError(404, 'NOT_FOUND', 'پرداخت یافت نشد');
  return { ...toPublicPayment(payment), authority: payment.authority, user: { ...payment.user, fullName: payment.user.name }, subscription: payment.subscription };
}

export async function listAuditLogs(filters = {}) {
  const page = safePage(filters.page, 1); const limit = safeLimit(filters.limit, 10);
  const adminId = filters.adminId ?? filters.userId;
  const where = { ...(adminId ? { adminId: String(adminId) } : {}), ...(filters.action ? { action: filters.action } : {}) };
  const [items, total] = await Promise.all([
    prisma.adminLog.findMany({ where, orderBy: { createdAt: filters.sortOrder === 'asc' ? 'asc' : 'desc' }, skip: (page - 1) * limit, take: limit, include: { admin: { select: { id: true, email: true, name: true } } } }),
    prisma.adminLog.count({ where }),
  ]);
  const normalizedItems = items.map(log => {
    let details = {};
    try { details = log.details ? JSON.parse(log.details) : {}; } catch { details = { rawDetails: log.details }; }
    return { ...log, userId: log.adminId, userEmail: log.admin?.email ?? null, entity: details.entity ?? null, entityId: details.entityId ?? null, ip: details.ip ?? null, userAgent: details.userAgent ?? null, metadata: details.metadata ?? null };
  });
  return { items: normalizedItems, meta: paginationMeta(page, limit, total) };
}

export async function listSupportTickets(filters = {}) {
  const page = safePage(filters.page, 1); const limit = safeLimit(filters.limit, 10);
  const where = {};
  if (filters.status) where.status = String(filters.status).toUpperCase();
  if (filters.search) where.OR = [
    { subject: { contains: filters.search, mode: 'insensitive' } },
    { message: { contains: filters.search, mode: 'insensitive' } },
    { trackingCode: { contains: filters.search, mode: 'insensitive' } },
    { guestIdentifier: { contains: filters.search, mode: 'insensitive' } },
    { user: { email: { contains: filters.search, mode: 'insensitive' } } },
    { user: { name: { contains: filters.search, mode: 'insensitive' } } },
    { user: { phoneNumber: { contains: filters.search, mode: 'insensitive' } } },
  ];
  const repliedBySelect = { id: true, email: true, name: true };
  const [items, total] = await Promise.all([
    prisma.supportTicket.findMany({
      where,
      orderBy: { createdAt: filters.sortOrder === 'asc' ? 'asc' : 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      include: {
        user: { select: { id: true, email: true, name: true, phoneNumber: true } },
        repliedBy: { select: repliedBySelect },
        messages: { orderBy: { createdAt: 'asc' } },
      },
    }),
    prisma.supportTicket.count({ where }),
  ]);
  return {
    items: items.map(t => {
      const messages = (t.messages || []).map(m => ({
        id: m.id,
        senderId: m.senderId || '',
        senderRole: String(m.senderType || 'User').toLowerCase() === 'user'
          ? 'user'
          : String(m.senderType || '').toLowerCase().includes('super') ? 'super_admin' : 'admin',
        text: m.message || '',
        attachmentUrl: m.attachments?.url || m.attachments?.attachmentUrl || '',
        attachmentName: m.attachments?.name || '',
        createdAt: m.createdAt,
        readAt: m.readAt || null,
      }));
      const unreadCount = messages.filter(m => m.senderRole === 'user' && !m.readAt).length;
      return {
        ...t,
        user: t.user ? { ...t.user, fullName: t.user.name } : null,
        repliedBy: t.repliedBy ? { ...t.repliedBy, fullName: t.repliedBy.name } : null,
        messages,
        unreadCount,
      };
    }),
    meta: paginationMeta(page, limit, total),
  };
}

/** Number of tickets that still contain unread messages from the user. */
export async function countUnreadSupportTickets() {
  try {
    return await prisma.supportTicket.count({
      where: {
        status: { notIn: ['CLOSED', 'RESOLVED'] },
        messages: { some: { senderType: 'User', readAt: null } },
      },
    });
  } catch {
    return 0;
  }
}

/** Admin ticket detail. Opening the ticket marks the user's messages as read. */
export async function getAdminSupportTicket(id) {
  const ticketId = ensureId(id, 'شناسه تیکت');
  const ticket = await prisma.supportTicket.findUnique({
    where: { id: ticketId },
    include: {
      messages: { orderBy: { createdAt: 'asc' } },
      user: { select: { id: true, email: true, name: true, phoneNumber: true } },
    },
  });
  if (!ticket) throw new AppError(404, 'NOT_FOUND', 'تیکت یافت نشد');
  if (prisma.supportTicketMessage?.updateMany) {
    await prisma.supportTicketMessage.updateMany({
      where: { ticketId, senderType: 'User', readAt: null },
      data: { readAt: new Date() },
    }).catch(() => {});
  }
  const messages = (ticket.messages || []).map(m => ({
    ...m,
    senderRole: String(m.senderType || 'User').toLowerCase() === 'user'
      ? 'user'
      : String(m.senderType || '').toLowerCase().includes('super') ? 'super_admin' : 'admin',
    text: m.message || '',
    attachmentUrl: m.attachments?.url || m.attachments?.attachmentUrl || '',
    attachmentName: m.attachments?.name || '',
    readAt: m.readAt || null,
  }));
  return {
    ...ticket,
    user: ticket.user ? { ...ticket.user, fullName: ticket.user.name } : null,
    messages,
    unreadCount: 0,
  };
}

export async function updateSupportTicket({ id: ticketId, body = {}, actor, req } = {}) {
  const id = ensureId(ticketId, 'شناسه تیکت');
  const existing = await prisma.supportTicket.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'تیکت یافت نشد');
  const data = {};
  if (body.status) {
    const status = String(body.status).toUpperCase();
    const fromStatus = String(existing.status || '').toUpperCase();
    const allowedTransitions = {
      OPEN: ['OPEN', 'IN_PROGRESS', 'ANSWERED', 'RESOLVED', 'CLOSED'],
      IN_PROGRESS: ['IN_PROGRESS', 'ANSWERED', 'RESOLVED', 'CLOSED'],
      ANSWERED: ['ANSWERED', 'RESOLVED', 'CLOSED', 'OPEN'],
      RESOLVED: ['RESOLVED', 'CLOSED'],
      CLOSED: ['CLOSED'],
    };
    if (!allowedTransitions[fromStatus]?.includes(status)) {
      throw new AppError(400, 'INVALID_TRANSITION', 'انتقال وضعیت نامعتبر است');
    }
    data.status = status;
  }
  if (body.priority) data.priority = body.priority;
  if (body.category) data.category = body.category;
  if (data.status === 'CLOSED') {
    data.closedAt = new Date();
    data.closedById = actor?.id || null;
  }
  const ticket = await prisma.supportTicket.update({ where: { id }, data });
  if (data.status === 'CLOSED') {
    if (prisma.supportTicketMessage?.updateMany) {
      await prisma.supportTicketMessage.updateMany({
        where: { ticketId: id, readAt: null },
        data: { readAt: new Date() },
      }).catch(() => {});
    }
    // Tell the user that support closed the ticket.
    try {
      if (existing.userId) {
        const { createNotification } = await import('./notification.service.js');
        await createNotification({
          userId: existing.userId,
          type: 'TICKET',
          title: 'تیکت بسته شد',
          body: `تیکت «${existing.subject}» توسط پشتیبانی بسته شد.`,
          link: `/tickets?ticket=${encodeURIComponent(id)}`,
        });
      }
    } catch { /* notification is best effort */ }
  }
  await safeLog({ userId: actor?.id, action: 'ADMIN_TICKET_UPDATED', entity: 'SupportTicket', entityId: id, req, metadata: { fields: Object.keys(data) } });
  return ticket;
}

export async function replyToSupportTicket({ id: ticketId, body = {}, actor, req } = {}) {
  const id = ensureId(ticketId, 'شناسه تیکت');
  const existing = await prisma.supportTicket.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'تیکت یافت نشد');
  const reply = String(body.reply ?? '').trim();
  if (!reply) throw new AppError(400, 'VALIDATION_ERROR', 'متن پاسخ الزامی است');
  const status = body.status ? String(body.status).toUpperCase() : 'ANSWERED';
  const fromStatus = String(existing.status || '').toUpperCase();
  const allowedTransitions = {
    OPEN: ['OPEN', 'IN_PROGRESS', 'ANSWERED', 'RESOLVED', 'CLOSED'],
    IN_PROGRESS: ['IN_PROGRESS', 'ANSWERED', 'RESOLVED', 'CLOSED'],
    ANSWERED: ['ANSWERED', 'RESOLVED', 'CLOSED', 'OPEN'],
    RESOLVED: ['RESOLVED', 'CLOSED'],
    CLOSED: ['CLOSED'],
  };
  if (!allowedTransitions[fromStatus]?.includes(status)) {
    throw new AppError(400, 'INVALID_TRANSITION', 'انتقال وضعیت نامعتبر است');
  }
  const repliedAt = new Date();
  const repliedById = actor?.id ?? null;
  const updateData = { status, reply, repliedAt, repliedById };
  if (status === 'CLOSED') {
    updateData.closedAt = repliedAt;
    updateData.closedById = repliedById;
  }
  const ticket = await prisma.supportTicket.update({
    where: { id },
    data: updateData,
    include: { repliedBy: { select: { id: true, email: true, name: true } } },
  });

  // Reply is also stored as a conversation message so both panels show the thread.
  const isSuper = String(actor?.role || '').toUpperCase() === 'SUPER_ADMIN';
  if (prisma.supportTicketMessage?.create) {
    const attachmentUrl = body.attachmentUrl || '';
    await prisma.supportTicketMessage.create({
      data: {
        ticketId: id,
        senderType: isSuper ? 'SuperAdmin' : 'Admin',
        senderId: repliedById,
        message: reply,
        attachments: attachmentUrl ? { url: attachmentUrl, name: body.attachmentName || '' } : undefined,
        readAt: null,
      },
    }).catch(() => {});
    await prisma.supportTicketMessage.updateMany({
      where: { ticketId: id, senderType: 'User', readAt: null },
      data: { readAt: repliedAt },
    }).catch(() => {});
  }

  // Notify the user who owns the ticket.
  try {
    if (existing.userId) {
      const { createNotification } = await import('./notification.service.js');
      await createNotification({
        userId: existing.userId,
        type: 'TICKET',
        title: 'پاسخ جدید پشتیبانی',
        body: `به تیکت «${existing.subject}» پاسخ داده شد.`,
        link: `/tickets?ticket=${encodeURIComponent(id)}`,
      });
    }
  } catch { /* notification is best effort */ }

  await safeLog({ userId: actor?.id, action: 'ADMIN_TICKET_REPLIED', entity: 'SupportTicket', entityId: id, req, metadata: { status, replyLength: reply.length, repliedById } });
  return {
    ...ticket,
    repliedBy: ticket.repliedBy ? { ...ticket.repliedBy, fullName: ticket.repliedBy.name } : null,
  };
}

export async function listSafetyMessages(filters = {}) {
  const page = safePage(filters.page, 1); const limit = safeLimit(filters.limit, 10);
  const where = {};
  if (filters.status) where.status = String(filters.status).toUpperCase();
  if (filters.userId) where.userId = String(filters.userId);
  if (filters.search) where.OR = [
    { text: { contains: filters.search, mode: 'insensitive' } },
    { recordNo: { contains: filters.search, mode: 'insensitive' } },
    { user: { email: { contains: filters.search, mode: 'insensitive' } } },
  ];
  const [items, total] = await Promise.all([
    prisma.safetyMessage.findMany({ where, orderBy: { createdAt: filters.sortOrder === 'asc' ? 'asc' : 'desc' }, skip: (page - 1) * limit, take: limit,
      include: { user: { select: { id: true, email: true, name: true } } } }),
    prisma.safetyMessage.count({ where }),
  ]);
  return { items: items.map(m => ({ ...m, user: { ...m.user, fullName: m.user.name } })), meta: paginationMeta(page, limit, total) };
}

export async function updateSafetyMessageStatus({ id: messageId, body = {}, actor, req } = {}) {
  const id = ensureId(messageId, 'شناسه پیام ایمنی');
  const existing = await prisma.safetyMessage.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'پیام ایمنی یافت نشد');
  const status = String(body.status ?? '').trim().toUpperCase();
  if (!SAFETY_MESSAGE_STATUSES.has(status)) throw new AppError(400, 'VALIDATION_ERROR', 'وضعیت پیام ایمنی نامعتبر است');
  const message = await prisma.safetyMessage.update({ where: { id }, data: {
    status,
    reviewNote: body.note?.trim() || null,
    reviewedById: actor?.id ?? null,
    reviewedAt: new Date(),
  } });
  await safeLog({ userId: actor?.id, action: status === 'APPROVED' ? 'ADMIN_SAFETY_MESSAGE_APPROVED' : 'ADMIN_SAFETY_MESSAGE_REJECTED', entity: 'SafetyMessage', entityId: id, req, metadata: { status, previousStatus: existing.status } });
  return message;
}

export async function listUserActivity(userId, filters = {}) {
  const id = ensureId(userId, 'شناسه کاربر');
  const page = safePage(filters.page, 1); const limit = safeLimit(filters.limit, 10);
  const user = await prisma.user.findUnique({ where: { id }, select: { id: true, email: true, name: true } });
  if (!user) throw new AppError(404, 'NOT_FOUND', 'کاربر یافت نشد');
  const where = { userId: id };
  if (filters.action) where.action = String(filters.action);
  if (filters.from || filters.to) where.createdAt = {
    ...(filters.from ? { gte: new Date(filters.from) } : {}),
    ...(filters.to ? { lte: new Date(filters.to) } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.activityLog.findMany({ where, orderBy: { createdAt: filters.sortOrder === 'asc' ? 'asc' : 'desc' }, skip: (page - 1) * limit, take: limit }),
    prisma.activityLog.count({ where }),
  ]);
  return { user: { ...user, fullName: user.name }, items, meta: paginationMeta(page, limit, total) };
}

export async function listAllPlans() { return prisma.plan.findMany({ orderBy: { createdAt: 'desc' } }); }
export const listPlans = listAllPlans;

export async function createPlan({ body = {}, actor, req } = {}) {
  const name = String(body.name ?? '').trim();
  const price = Number(body.price); const durationDays = Number(body.durationDays ?? body.duration);
  if (name.length < 2 || name.length > 120 || !Number.isSafeInteger(price) || price < 0 || !Number.isInteger(durationDays) || durationDays < 1) throw new AppError(400, 'VALIDATION_ERROR', 'اطلاعات پلن معتبر نیست');
  const features = normalizePlanFeatures(body.features);
  const plan = await prisma.plan.create({ data: { name, description: body.description?.trim() || null, price, durationDays, features, isActive: body.isActive ?? true } });
  await safeLog({ userId: actor?.id, action: 'ADMIN_PLAN_CREATED', entity: 'Plan', entityId: plan.id, req });
  return plan;
}

export async function updatePlan({ id: planId, body = {}, actor, req } = {}) {
  const id = ensureId(planId, 'شناسه پلن');
  const existing = await prisma.plan.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'پلن یافت نشد');
  const data = {};
  if (body.name !== undefined) data.name = String(body.name).trim();
  if (body.description !== undefined) data.description = body.description?.trim() || null;
  if (body.price !== undefined) data.price = Number(body.price);
  if (body.durationDays !== undefined || body.duration !== undefined) data.durationDays = Number(body.durationDays ?? body.duration);
  if (body.features !== undefined) data.features = normalizePlanFeatures(body.features);
  if (body.isActive !== undefined) data.isActive = Boolean(body.isActive);
  if (!Object.keys(data).length) throw new AppError(400, 'VALIDATION_ERROR', 'هیچ فیلدی برای به‌روزرسانی ارسال نشده است');
  if (data.name !== undefined && (data.name.length < 2 || data.name.length > 120)) throw new AppError(400, 'VALIDATION_ERROR', 'نام پلن نامعتبر است');
  if (data.price !== undefined && (!Number.isSafeInteger(data.price) || data.price < 0)) throw new AppError(400, 'VALIDATION_ERROR', 'قیمت پلن نامعتبر است');
  if (data.durationDays !== undefined && (!Number.isInteger(data.durationDays) || data.durationDays < 1)) throw new AppError(400, 'VALIDATION_ERROR', 'مدت پلن نامعتبر است');
  const plan = await prisma.plan.update({ where: { id }, data });
  await safeLog({ userId: actor?.id, action: 'ADMIN_PLAN_UPDATED', entity: 'Plan', entityId: id, req, metadata: { fields: Object.keys(data) } });
  return plan;
}

export async function deletePlan({ id: planId, actor, req } = {}) {
  const id = ensureId(planId, 'شناسه پلن');
  const existing = await prisma.plan.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'پلن یافت نشد');
  const plan = await prisma.plan.update({ where: { id }, data: { isActive: false } });
  await safeLog({ userId: actor?.id, action: 'ADMIN_PLAN_DEACTIVATED', entity: 'Plan', entityId: id, req });
  return plan;
}

// ---------------------------------------------------------------------------
// SUPER_ADMIN subscription management
// ---------------------------------------------------------------------------

const SUBSCRIPTION_STATUS_MAP = {
  active: 'ACTIVE',
  expired: 'EXPIRED',
  canceled: 'CANCELED',
  suspended: 'SUSPENDED',
};

function normalizeSubscriptionFilterStatus(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  return SUBSCRIPTION_STATUS_MAP[raw.toLowerCase()] ?? raw.toUpperCase();
}

function subscriptionExpiry(sub) {
  return sub.expiresAt ?? sub.endDate;
}

function toAdminSubscription(sub) {
  if (!sub) return null;
  const expiry = subscriptionExpiry(sub);
  const publicSub = toPublicSubscription(sub);
  return {
    ...publicSub,
    expiresAt: expiry,
    endDate: expiry,
    endsAt: expiry,
    createdAt: sub.createdAt ?? null,
    user: sub.user ?? undefined,
  };
}

function parseAuditDetails(log) {
  let details = {};
  try { details = log.details ? JSON.parse(log.details) : {}; } catch { details = { rawDetails: log.details }; }
  return {
    ...log,
    userId: log.adminId,
    userEmail: log.admin?.email ?? null,
    entity: details.entity ?? null,
    entityId: details.entityId ?? null,
    ip: details.ip ?? null,
    userAgent: details.userAgent ?? null,
    metadata: details.metadata ?? null,
  };
}

export async function listSubscriptions(filters = {}) {
  const page = safePage(filters.page, 1);
  const limit = safeLimit(filters.limit, 10);
  const now = new Date();
  const status = normalizeSubscriptionFilterStatus(filters.status);
  const where = {};

  if (status === 'ACTIVE') {
    where.status = 'ACTIVE';
    where.OR = [
      { expiresAt: { gt: now } },
      { expiresAt: null, endDate: { gt: now } },
    ];
  } else if (status === 'EXPIRED') {
    where.OR = [
      { status: 'EXPIRED' },
      { expiresAt: { lte: now } },
      { expiresAt: null, endDate: { lte: now } },
    ];
  } else if (['CANCELED', 'SUSPENDED'].includes(status)) {
    where.status = status;
  }

  const search = typeof filters.search === 'string' ? toAsciiDigits(filters.search.trim()) : '';
  if (search) {
    const searchWhere = {
      OR: [
        { subscriptionCode: { contains: search, mode: 'insensitive' } },
        { user: { phoneNumber: { contains: search, mode: 'insensitive' } } },
        { user: { name: { contains: search, mode: 'insensitive' } } },
        { user: { email: { contains: search, mode: 'insensitive' } } },
      ],
    };
    where.AND = [...(where.AND ?? []), searchWhere];
  }

  const [items, total] = await Promise.all([
    prisma.subscription.findMany({
      where,
      orderBy: [{ endDate: 'desc' }, { createdAt: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
      include: {
        plan: true,
        user: { select: { id: true, name: true, email: true, phoneNumber: true, role: true } },
      },
    }),
    prisma.subscription.count({ where }),
  ]);

  return {
    items: items.map((sub) => toAdminSubscription({ ...sub, user: { ...sub.user, fullName: sub.user.name } })),
    meta: paginationMeta(page, limit, total),
  };
}

export async function getSubscriptionDetail(subscriptionId) {
  const id = ensureId(subscriptionId, 'شناسه اشتراک');
  const subscription = await prisma.subscription.findUnique({
    where: { id },
    include: {
      plan: true,
      user: { select: { id: true, name: true, email: true, phoneNumber: true, role: true } },
      codeHistory: { orderBy: { issuedAt: 'desc' } },
    },
  });
  if (!subscription) throw new AppError(404, 'NOT_FOUND', 'اشتراک یافت نشد');

  const [payments, eligiblePayments, auditLogs, notifications] = await Promise.all([
    prisma.payment.findMany({
      where: { OR: [{ subscriptionId: id }, { userId: subscription.userId }] },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { plan: true },
    }),
    prisma.payment.findMany({
      where: {
        userId: subscription.userId,
        status: 'SUCCESS',
        verifiedAt: { not: null },
        subscriptionId: null,
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: { plan: true },
    }),
    prisma.adminLog.findMany({
      where: { details: { contains: `"entityId":"${id}"` } },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { admin: { select: { id: true, email: true, name: true } } },
    }),
    prisma.notification.findMany({
      where: { subscriptionId: id },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
  ]);

  return {
    subscription: toAdminSubscription({
      ...subscription,
      user: { ...subscription.user, fullName: subscription.user.name },
    }),
    codeHistory: subscription.codeHistory,
    payments: payments.map(toPublicPayment),
    eligiblePayments: eligiblePayments.map(toPublicPayment),
    auditLogs: auditLogs.map(parseAuditDetails),
    notifications,
  };
}

function loadSubscriptionForUpdate(id) {
  return prisma.subscription.findUnique({ where: { id }, include: { plan: true } });
}

export async function extendSubscription({ id: subscriptionId, body = {}, actor, req } = {}) {
  ensureSuperAdmin(actor);
  const id = ensureId(subscriptionId, 'شناسه اشتراک');
  const durationDays = Number(body.durationDays);
  if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 3650) {
    throw new AppError(400, 'VALIDATION_ERROR', 'مدت تمدید باید بین ۱ تا ۳۶۵۰ روز باشد');
  }
  const existing = await loadSubscriptionForUpdate(id);
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'اشتراک یافت نشد');

  const planId = body.planId ? ensureId(body.planId, 'شناسه پلن') : existing.planId;
  if (planId !== existing.planId) {
    const plan = await prisma.plan.findUnique({ where: { id: planId }, select: { id: true } });
    if (!plan) throw new AppError(404, 'NOT_FOUND', 'پلن یافت نشد');
  }

  const now = new Date();
  const previousExpiry = subscriptionExpiry(existing);
  const base = previousExpiry && new Date(previousExpiry) > now ? new Date(previousExpiry) : now;
  const nextExpiry = new Date(base.getTime() + durationDays * DAY_MS);

  const updated = await prisma.$transaction(async (tx) => {
    const fresh = await tx.subscription.update({
      where: { id },
      data: {
        planId,
        expiresAt: nextExpiry,
        endDate: nextExpiry,
        status: existing.status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE',
      },
      include: { plan: true },
    });
    return fresh;
  });

  await safeLog({
    userId: actor?.id,
    action: 'ADMIN_SUBSCRIPTION_EXTENDED',
    entity: 'Subscription',
    entityId: id,
    req,
    metadata: {
      subscriptionId: id,
      previousExpiresAt: previousExpiry,
      newExpiresAt: nextExpiry,
      baseDate: base,
      durationDays,
      planId,
    },
  });

  return toAdminSubscription(updated);
}

export async function updateSubscriptionDates({ id: subscriptionId, body = {}, actor, req } = {}) {
  ensureSuperAdmin(actor);
  const id = ensureId(subscriptionId, 'شناسه اشتراک');
  const existing = await loadSubscriptionForUpdate(id);
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'اشتراک یافت نشد');

  const startDate = body.startDate !== undefined ? new Date(body.startDate) : new Date(existing.startDate);
  const expiresInput = body.expiresAt ?? body.endDate;
  const expiresAt = expiresInput !== undefined
    ? new Date(expiresInput)
    : new Date(subscriptionExpiry(existing));

  if (Number.isNaN(startDate.getTime()) || Number.isNaN(expiresAt.getTime())) {
    throw new AppError(400, 'VALIDATION_ERROR', 'تاریخ شروع یا پایان نامعتبر است');
  }
  if (expiresAt <= startDate) {
    throw new AppError(400, 'VALIDATION_ERROR', 'تاریخ پایان باید بعد از تاریخ شروع باشد');
  }

  const now = new Date();
  const nextStatus = existing.status === 'SUSPENDED'
    ? 'SUSPENDED'
    : expiresAt > now ? 'ACTIVE' : 'EXPIRED';

  const updated = await prisma.$transaction(async (tx) => tx.subscription.update({
    where: { id },
    data: { startDate, expiresAt, endDate: expiresAt, status: nextStatus },
    include: { plan: true },
  }));

  await safeLog({
    userId: actor?.id,
    action: 'ADMIN_SUBSCRIPTION_DATES_CHANGED',
    entity: 'Subscription',
    entityId: id,
    req,
    metadata: {
      subscriptionId: id,
      previousStartDate: existing.startDate,
      previousExpiresAt: subscriptionExpiry(existing),
      newStartDate: startDate,
      newExpiresAt: expiresAt,
      previousStatus: existing.status,
      newStatus: nextStatus,
    },
  });

  return toAdminSubscription(updated);
}

export async function suspendSubscription({ id: subscriptionId, body = {}, actor, req } = {}) {
  ensureSuperAdmin(actor);
  const id = ensureId(subscriptionId, 'شناسه اشتراک');
  const existing = await loadSubscriptionForUpdate(id);
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'اشتراک یافت نشد');
  if (existing.status !== 'ACTIVE') {
    throw new AppError(409, 'INVALID_SUBSCRIPTION_STATUS', 'فقط اشتراک فعال قابل تعلیق است');
  }

  const updated = await prisma.$transaction(async (tx) => tx.subscription.update({
    where: { id },
    data: { status: 'SUSPENDED' },
    include: { plan: true },
  }));

  await safeLog({
    userId: actor?.id,
    action: 'ADMIN_SUBSCRIPTION_SUSPENDED',
    entity: 'Subscription',
    entityId: id,
    req,
    metadata: { subscriptionId: id, previousStatus: existing.status, newStatus: 'SUSPENDED', reason: body.reason ?? null },
  });

  return toAdminSubscription(updated);
}

export async function resumeSubscription({ id: subscriptionId, body = {}, actor, req } = {}) {
  ensureSuperAdmin(actor);
  const id = ensureId(subscriptionId, 'شناسه اشتراک');
  const existing = await loadSubscriptionForUpdate(id);
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'اشتراک یافت نشد');
  if (existing.status !== 'SUSPENDED') {
    throw new AppError(409, 'INVALID_SUBSCRIPTION_STATUS', 'فقط اشتراک معلق قابل فعال‌سازی مجدد است');
  }

  const now = new Date();
  const newStatus = subscriptionExpiry(existing) > now ? 'ACTIVE' : 'EXPIRED';
  const updated = await prisma.$transaction(async (tx) => tx.subscription.update({
    where: { id },
    data: { status: newStatus },
    include: { plan: true },
  }));

  await safeLog({
    userId: actor?.id,
    action: 'ADMIN_SUBSCRIPTION_RESUMED',
    entity: 'Subscription',
    entityId: id,
    req,
    metadata: { subscriptionId: id, previousStatus: existing.status, newStatus, reason: body.reason ?? null },
  });

  return toAdminSubscription(updated);
}

export async function cancelSubscriptionAdmin({ id: subscriptionId, body = {}, actor, req } = {}) {
  ensureSuperAdmin(actor);
  const id = ensureId(subscriptionId, 'شناسه اشتراک');
  const existing = await loadSubscriptionForUpdate(id);
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'اشتراک یافت نشد');

  if (existing.status === 'CANCELED') {
    return toAdminSubscription(existing);
  }

  const updated = await prisma.$transaction(async (tx) => tx.subscription.update({
    where: { id },
    data: { status: 'CANCELED' },
    include: { plan: true },
  }));

  await safeLog({
    userId: actor?.id,
    action: 'ADMIN_SUBSCRIPTION_CANCELED',
    entity: 'Subscription',
    entityId: id,
    req,
    metadata: {
      subscriptionId: id,
      previousStatus: existing.status,
      newStatus: 'CANCELED',
      expiresAt: subscriptionExpiry(existing),
      reason: body.reason ?? null,
    },
  });

  return toAdminSubscription(updated);
}

// Activates a purchased plan only from a payment that was verified by the gateway.
export async function activatePaidSubscription({ body = {}, actor, req } = {}) {
  ensureSuperAdmin(actor);
  const paymentId = ensureId(body.paymentId, 'شناسه پرداخت');

  const outcome = await prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({ where: { id: paymentId }, include: { plan: true } });
    if (!payment) throw new AppError(404, 'NOT_FOUND', 'پرداخت یافت نشد');

    const amount = Number(payment.amountToman);
    if (
      payment.status !== 'SUCCESS' ||
      !payment.verifiedAt ||
      !Number.isSafeInteger(amount) ||
      amount <= 0
    ) {
      throw new AppError(409, 'PAYMENT_NOT_VERIFIED', 'فعال‌سازی خرید فقط پس از تأیید معتبر پرداخت مجاز است');
    }
    if (payment.subscriptionId) {
      throw new AppError(409, 'PAYMENT_ALREADY_ACTIVATED', 'این پرداخت قبلاً به یک اشتراک متصل شده است');
    }

    const subscription = await activateSubscription(tx, {
      userId: payment.userId,
      planId: payment.planId,
      durationDays: payment.durationDays,
      source: 'PURCHASE',
    });

    await tx.payment.update({
      where: { id: payment.id },
      data: { subscriptionId: subscription.id },
    });

    return { subscription, payment };
  });

  await safeLog({
    userId: actor?.id,
    action: 'ADMIN_SUBSCRIPTION_ACTIVATED_FROM_PAYMENT',
    entity: 'Subscription',
    entityId: outcome.subscription.id,
    req,
    metadata: {
      subscriptionId: outcome.subscription.id,
      userId: outcome.payment.userId,
      planId: outcome.payment.planId,
      paymentId: outcome.payment.id,
      amountToman: outcome.payment.amountToman,
      durationDays: outcome.payment.durationDays,
    },
  });

  const fresh = await prisma.subscription.findUnique({ where: { id: outcome.subscription.id }, include: { plan: true } });
  return toAdminSubscription(fresh ?? outcome.subscription);
}

// ---------------------------------------------------------------------------
// SUPER_ADMIN user blocking / deletion / subscription reset
// ---------------------------------------------------------------------------

export async function blockUser({ id, actor, req } = {}) {
  ensureSuperAdmin(actor);
  const userId = ensureId(id, 'شناسه کاربر');
  const existing = await prisma.user.findUnique({ where: { id: userId } });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'کاربر یافت نشد');
  if (existing.role === 'SUPER_ADMIN') throw new AppError(403, 'FORBIDDEN', 'بلاک کردن مدیر ارشد مجاز نیست');

  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.user.update({
      where: { id: userId },
      data: { isActive: false, tokenVersion: { increment: 1 } },
      select: { id: true, email: true, name: true, role: true, jobRole: true, province: true, isActive: true, phoneNumber: true, createdAt: true, updatedAt: true },
    });
    await tx.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    return u;
  });
  await deleteCachedJson(`auth:user:${userId}`);
  await safeLog({ userId: actor?.id, action: 'ADMIN_USER_BLOCKED', entity: 'User', entityId: userId, req });
  return { ...updated, fullName: updated.name, phone: updated.phoneNumber };
}

export async function unblockUser({ id, actor, req } = {}) {
  ensureSuperAdmin(actor);
  const userId = ensureId(id, 'شناسه کاربر');
  const existing = await prisma.user.findUnique({ where: { id: userId } });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'کاربر یافت نشد');

  const updated = await prisma.user.update({
    where: { id: userId },
    data: { isActive: true },
    select: { id: true, email: true, name: true, role: true, jobRole: true, province: true, isActive: true, phoneNumber: true, createdAt: true, updatedAt: true },
  });
  await deleteCachedJson(`auth:user:${userId}`);
  await safeLog({ userId: actor?.id, action: 'ADMIN_USER_UNBLOCKED', entity: 'User', entityId: userId, req });
  return { ...updated, fullName: updated.name, phone: updated.phoneNumber };
}

export async function deleteUser({ id, actor, req } = {}) {
  ensureSuperAdmin(actor);
  const userId = ensureId(id, 'شناسه کاربر');
  const existing = await prisma.user.findUnique({ where: { id: userId } });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'کاربر یافت نشد');
  if (existing.role === 'SUPER_ADMIN') throw new AppError(403, 'FORBIDDEN', 'حذف مدیر ارشد مجاز نیست');

  // Reuse anonymization logic.
  const randomHash = await (await import('../utils/hash.util.js')).hashPassword((await import('node:crypto')).randomUUID());
  await prisma.$transaction(async (tx) => {
    await tx.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    await tx.syncRecord.deleteMany({ where: { userId } });
    await tx.syncOperation.deleteMany({ where: { userId } });
    await tx.calculationHistory.deleteMany({ where: { userId } });
    await tx.notification.deleteMany({ where: { userId } });
    await tx.user.update({
      where: { id: userId },
      data: {
        email: `deleted+${userId}@deleted.local`,
        phoneNumber: null,
        name: null,
        jobRole: null,
        province: null,
        avatarUrl: null,
        phoneEncrypted: null,
        phoneHash: null,
        password: randomHash,
        isActive: false,
        tokenVersion: { increment: 1 },
      },
    });
  });
  try { await deleteCachedJson(`auth:user:${userId}`); } catch {}
  await safeLog({ userId: actor?.id, action: 'ADMIN_USER_DELETED', entity: 'User', entityId: userId, req });
  return { id: userId, deleted: true };
}

export async function resetUserSubscription({ id, actor, req } = {}) {
  ensureSuperAdmin(actor);
  const userId = ensureId(id, 'شناسه کاربر');
  const existing = await prisma.user.findUnique({ where: { id: userId } });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'کاربر یافت نشد');

  await prisma.subscription.updateMany({
    where: { userId },
    data: { status: 'CANCELED', endDate: new Date(), expiresAt: new Date() },
  });
  await safeLog({ userId: actor?.id, action: 'ADMIN_SUBSCRIPTION_RESET', entity: 'User', entityId: userId, req });
  return { userId, reset: true };
}

export async function resetUserAccount({ id, actor, req } = {}) {
  const role = String(actor?.role || '').toUpperCase();
  if (role !== 'ADMIN' && role !== 'SUPER_ADMIN') {
    throw new AppError(403, 'FORBIDDEN', 'این عملیات فقط برای ادمین و سوپر ادمین مجاز است');
  }
  const userId = ensureId(id, 'شناسه کاربر');
  if (actor?.id === userId) {
    throw new AppError(400, 'SELF_MODIFICATION_BLOCKED', 'مدیر نمی‌تواند حساب خودش را ریفرش کند');
  }
  const existing = await prisma.user.findUnique({ where: { id: userId } });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'کاربر یافت نشد');
  if (existing.role === 'SUPER_ADMIN' && role !== 'SUPER_ADMIN') {
    throw new AppError(403, 'FORBIDDEN', 'ریفرش مدیر ارشد توسط ادمین مجاز نیست');
  }

  // Soft reset: the row stays (projects, orders and logs still reference it),
  // but every login identifier is cleared and the password is replaced by a
  // random hash, so the same phone number can register again as a new account
  // and the old password never works. All sessions are revoked in the same
  // transaction and tokenVersion is raised.
  const randomHash = await hashPassword(randomUUID());
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: {
        email: null,
        phoneNumber: null,
        phoneEncrypted: null,
        phoneHash: null,
        identifier: null,
        chatAlias: null,
        password: randomHash,
        name: null,
        jobRole: null,
        province: null,
        avatarUrl: null,
        status: 'Reset',
        isActive: false,
        // Clear the trial window so a new registration starts a fresh 7-day trial.
        trialStartedAt: null,
        trialEndsAt: null,
        failedLoginCount: 0,
        lockedUntil: null,
        lastLoginAt: null,
        tokenVersion: { increment: 1 },
      },
    });
    await tx.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: now },
    });
  });

  try { await deleteCachedJson(`auth:user:${userId}`); } catch { /* cache is best effort */ }
  await safeLog({
    userId: actor?.id,
    action: 'ADMIN_USER_RESET',
    entity: 'User',
    entityId: userId,
    req,
    metadata: { targetUserId: userId, resetAt: now.toISOString() },
  });
  return { userId, reset: true };
}

export async function listUserDevices(userId, filters = {}) {
  const id = ensureId(userId, 'شناسه کاربر');
  const page = safePage(filters.page, 1);
  const limit = safeLimit(filters.limit, 10);
  const user = await prisma.user.findUnique({ where: { id }, select: { id: true } });
  if (!user) throw new AppError(404, 'NOT_FOUND', 'کاربر یافت نشد');

  const where = { userId: id };
  const status = String(filters.status ?? '').toLowerCase();
  if (status === 'active') where.revokedAt = null;
  else if (status === 'revoked') where.revokedAt = { not: null };

  const [rows, total] = await Promise.all([
    prisma.refreshToken.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true, deviceId: true, platform: true, deviceModel: true, deviceType: true,
        os: true, browser: true, ip: true, userAgent: true, lastActivityAt: true,
        createdAt: true, revokedAt: true,
      },
    }),
    prisma.refreshToken.count({ where }),
  ]);

  const items = rows.map((row) => {
    // Old rows (before the device columns existed) are parsed on the fly.
    const parsed = parseUserAgent(row.userAgent);
    const deviceModel = row.deviceModel ?? parsed.deviceModel ?? null;
    const os = row.os ?? parsed.os ?? null;
    const browser = row.browser ?? parsed.browser ?? null;
    const platform = row.deviceType ?? parsed.platform ?? 'unknown';
    return {
      id: row.id,
      deviceId: row.deviceId ?? null,
      platform,
      clientPlatform: row.platform ?? 'WEB',
      deviceModel,
      os,
      browser,
      ip: row.ip ?? null,
      userAgent: row.userAgent ?? null,
      lastSeenAt: row.lastActivityAt ?? row.createdAt ?? null,
      createdAt: row.createdAt,
      revokedAt: row.revokedAt ?? null,
      active: !row.revokedAt,
      readableDevice: buildReadableDevice({ deviceModel, os, browser, platform }),
    };
  });

  return { items, meta: paginationMeta(page, limit, total) };
}

// Passwordless login request history for the admin panel.
// Returns a per-identifier summary (counts of all/failed/rejected requests)
// plus the paginated row list.
export async function listLoginAttempts(filters = {}) {
  const page = safePage(filters.page, 1);
  const limit = safeLimit(filters.limit, 20);
  const where = {};
  if (filters.identifier) {
    const id = toAsciiDigits(String(filters.identifier).trim());
    where.OR = [
      { identifier: { contains: id, mode: 'insensitive' } },
      { phoneNumber: { contains: id, mode: 'insensitive' } },
    ];
  }
  if (filters.action) where.action = String(filters.action);
  if (filters.outcome) where.outcome = String(filters.outcome);
  if (filters.from || filters.to) {
    where.createdAt = {
      ...(filters.from ? { gte: filters.from } : {}),
      ...(filters.to ? { lte: filters.to } : {}),
    };
  }

  const summaryWhere = {};
  if (where.OR) summaryWhere.OR = where.OR;
  if (where.createdAt) summaryWhere.createdAt = where.createdAt;

  const [items, total, grouped] = await Promise.all([
    prisma.loginAttempt.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
    prisma.loginAttempt.count({ where }),
    prisma.loginAttempt.groupBy({
      by: ['identifier', 'phoneNumber', 'outcome'],
      where: summaryWhere,
      _count: { _all: true },
      _max: { createdAt: true },
    }),
  ]);

  const map = new Map();
  for (const row of grouped) {
    const key = row.identifier || row.phoneNumber || 'ناشناس';
    const entry = map.get(key) || {
      identifier: row.identifier || null,
      phoneNumber: row.phoneNumber || null,
      total: 0,
      failed: 0,
      rejected: 0,
      pending: 0,
      success: 0,
      lastRequestAt: null,
    };
    const count = row._count?._all ?? 0;
    entry.total += count;
    const outcome = String(row.outcome || '').toUpperCase();
    if (outcome === 'FAILED') entry.failed += count;
    else if (outcome === 'REJECTED') entry.rejected += count;
    else if (outcome === 'PENDING') entry.pending += count;
    else if (outcome === 'SUCCESS') entry.success += count;
    if (!entry.phoneNumber && row.phoneNumber) entry.phoneNumber = row.phoneNumber;
    const at = row._max?.createdAt ? new Date(row._max.createdAt) : null;
    if (at && (!entry.lastRequestAt || at > entry.lastRequestAt)) entry.lastRequestAt = at;
    map.set(key, entry);
  }
  const summary = [...map.values()].sort((a, b) => b.total - a.total);
  return { items, summary, meta: paginationMeta(page, limit, total) };
}

// Activation codes (passwordless auth). Every code must be bound to an account
// (user id and/or identifier) so it cannot activate any other account.
export async function createActivationCodes({ body = {}, actor, req } = {}) {
  const count = Math.min(100, Math.max(1, Number(body.count) || 1));
  const expiresInHours = Math.max(1, Number(body.expires_in_hours || body.expiresInHours) || 24);
  const rawIdentifier = body.identifier || body.phone_number || body.phoneNumber || null;
  const userId = body.user_id || body.userId || null;
  let user = null;
  if (userId) {
    user = await prisma.user.findUnique({ where: { id: String(userId) } });
    if (!user) throw new AppError(404, 'NOT_FOUND', 'کاربر یافت نشد');
  } else if (rawIdentifier) {
    const id = String(rawIdentifier).trim();
    user = await prisma.user.findFirst({ where: { OR: [{ identifier: id }, { phoneNumber: id }] } });
    if (!user) throw new AppError(404, 'NOT_FOUND', 'کاربر یافت نشد');
  } else {
    throw new AppError(400, 'VALIDATION_ERROR', 'برای صدور کد فعال‌سازی، شناسه حساب یا شناسه کاربر الزامی است');
  }
  const boundUserId = user.id;
  const boundIdentifier = user.identifier || user.phoneNumber || rawIdentifier || null;
  if (!boundIdentifier) throw new AppError(400, 'VALIDATION_ERROR', 'این حساب شناسه قابل اتصال ندارد');

  const expiresAt = new Date(Date.now() + expiresInHours * 60 * 60 * 1000);
  const codes = [];
  for (let i = 0; i < count; i++) {
    let code = String(randomInt(10000000, 100000000));
    for (let j = 0; j < 5; j++) {
      const exists = await prisma.activationCode.findUnique({ where: { code } });
      if (!exists) break;
      code = String(randomInt(10000000, 100000000));
    }
    const rec = await prisma.activationCode.create({
      data: {
        code,
        userId: boundUserId,
        identifier: boundIdentifier,
        expiresAt,
        status: 'ACTIVE',
        createdByAdminId: actor?.id || null,
      },
    });
    codes.push(rec);
  }
  await safeLog({ userId: actor?.id, action: 'ADMIN_ACTIVATION_CODES_CREATED', entity: 'ActivationCode', req, metadata: { count, userId: boundUserId, identifier: boundIdentifier } });
  return codes;
}

export async function listActivationCodes(filters = {}) {
  const page = safePage(filters.page, 1);
  const limit = safeLimit(filters.limit, 20);
  const where = {};
  if (filters.status) where.status = filters.status;
  const [items, total] = await Promise.all([
    prisma.activationCode.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
    prisma.activationCode.count({ where }),
  ]);
  return { items, meta: paginationMeta(page, limit, total) };
}

export async function revokeActivationCode(id) {
  const code = await prisma.activationCode.findUnique({ where: { id } });
  if (!code) throw new AppError(404, 'NOT_FOUND', 'کد یافت نشد');
  return prisma.activationCode.update({ where: { id }, data: { status: 'REVOKED' } });
}
