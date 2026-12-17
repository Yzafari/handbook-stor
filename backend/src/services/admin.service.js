import prisma from '../config/database.js';
import { AppError } from '../utils/response.util.js';
import { encrypt } from '../utils/hash.util.js';
import { logEvent } from './audit.service.js';
import { toPublicPayment } from './payment.service.js';
import { toPublicSubscription, activateSubscription } from './subscription.service.js';
import { deleteCachedJson } from './cache/redis-cache.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const PAYMENT_SORT_FIELDS = new Set(['createdAt', 'amountToman', 'status']);
const USER_SORT_FIELDS = new Set(['createdAt', 'name', 'email']);
const SAFETY_MESSAGE_STATUSES = new Set(['PENDING', 'APPROVED', 'REJECTED']);
const safePage = (v, fallback) => Math.max(1, Number.isInteger(Number(v)) ? Number(v) : fallback);
const safeLimit = (v, fallback) => Math.min(100, safePage(v, fallback));
const paginationMeta = (page, limit, total) => ({ page, limit, total, totalPages: Math.ceil(total / limit) });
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
  if (filters.search) where.OR = [
    { email: { contains: filters.search, mode: 'insensitive' } },
    { name: { contains: filters.search, mode: 'insensitive' } },
  ];
  const [items, total] = await Promise.all([
    prisma.user.findMany({ where, orderBy: { [sortBy]: sortOrder }, skip: (page - 1) * limit, take: limit,
      select: { id: true, email: true, name: true, role: true, jobRole: true, province: true, isActive: true, lastLoginAt: true, createdAt: true, updatedAt: true } }),
    prisma.user.count({ where }),
  ]);
  return { items: items.map(u => ({ ...u, fullName: u.name })), meta: paginationMeta(page, limit, total) };
}

export async function getUserDetail(userId) {
  const id = ensureId(userId, 'شناسه کاربر');
  const user = await prisma.user.findUnique({ where: { id }, select: {
    id: true, email: true, name: true, role: true, jobRole: true, province: true, isActive: true, avatarUrl: true,
    lastLoginAt: true, failedLoginCount: true, lockedUntil: true, createdAt: true, updatedAt: true,
  } });
  if (!user) throw new AppError(404, 'NOT_FOUND', 'کاربر یافت نشد');
  const [subscription, payments, logs] = await Promise.all([
    prisma.subscription.findFirst({ where: { userId: id }, orderBy: { endDate: 'desc' }, include: { plan: true } }),
    prisma.payment.findMany({ where: { userId: id }, orderBy: { createdAt: 'desc' }, take: 20, include: { plan: true } }),
    prisma.adminLog.findMany({ where: { adminId: id }, orderBy: { createdAt: 'desc' }, take: 20 }),
  ]);
  return { user: { ...user, fullName: user.name }, subscription: subscription ? toPublicSubscription(subscription) : null,
    recentPayments: payments.map(toPublicPayment), recentAuditLogs: logs };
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
  }));

  await safeLog({
    userId: actor?.id,
    action: 'ADMIN_GIFT_SUBSCRIPTION_GRANTED',
    entity: 'Subscription',
    entityId: created.id,
    req,
    metadata: { subscriptionId: created.id, userId, planId: plan.id, durationDays: requestedDays, subscriptionCode: created.subscriptionCode ?? null },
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
    { user: { email: { contains: filters.search, mode: 'insensitive' } } },
  ];
  const repliedBySelect = { id: true, email: true, name: true };
  const [items, total] = await Promise.all([
    prisma.supportTicket.findMany({ where, orderBy: { createdAt: filters.sortOrder === 'asc' ? 'asc' : 'desc' }, skip: (page - 1) * limit, take: limit,
      include: { user: { select: { id: true, email: true, name: true } }, repliedBy: { select: repliedBySelect } } }),
    prisma.supportTicket.count({ where }),
  ]);
  return {
    items: items.map(t => ({
      ...t,
      user: { ...t.user, fullName: t.user.name },
      repliedBy: t.repliedBy ? { ...t.repliedBy, fullName: t.repliedBy.name } : null,
    })),
    meta: paginationMeta(page, limit, total),
  };
}

export async function replyToSupportTicket({ id: ticketId, body = {}, actor, req } = {}) {
  const id = ensureId(ticketId, 'شناسه تیکت');
  const existing = await prisma.supportTicket.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'تیکت یافت نشد');
  const reply = String(body.reply ?? '').trim();
  if (!reply) throw new AppError(400, 'VALIDATION_ERROR', 'متن پاسخ الزامی است');
  const status = body.status ? String(body.status).toUpperCase() : 'ANSWERED';
  const repliedAt = new Date();
  const repliedById = actor?.id ?? null;
  const ticket = await prisma.supportTicket.update({
    where: { id },
    data: { status, reply, repliedAt, repliedById },
    include: { repliedBy: { select: { id: true, email: true, name: true } } },
  });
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
  const plan = await prisma.plan.create({ data: { name, description: body.description?.trim() || null, price, durationDays, isActive: body.isActive ?? true } });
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
