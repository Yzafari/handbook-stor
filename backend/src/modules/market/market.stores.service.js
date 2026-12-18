import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';
import { createNotification } from '../../services/notification.service.js';
import { writeAudit } from './market.audit.js';
import { checkStoreAction, storeNotification } from './market.store-rules.js';
import { recomputeForStore } from './market.availability.js';
import { parsePagination } from './market.logic.js';

const BLOCKING_STATUSES = [
  'PENDING',
  'UNDER_REVIEW',
  'APPROVED',
  'RESTRICTED',
  'SUSPENDED',
];

const OWNER_SELECT = {
  id: true,
  code: true,
  name: true,
  managerName: true,
  description: true,
  licenseNumber: true,
  documents: true,
  address: true,
  province: true,
  city: true,
  phone: true,
  logoUrl: true,
  status: true,
  financialStatus: true,
  priceUpdateMode: true,
  reviewNote: true,
  needsCorrection: true,
  reviewedAt: true,
  createdAt: true,
  updatedAt: true,
};

const ADMIN_SELECT = {
  ...OWNER_SELECT,
  commissionRate: true,
  reviewedById: true,
  owner: {
    select: {
      id: true,
      name: true,
      email: true,
    },
  },
};

function generateStoreSlug(name) {
  if (!name) return null;
  return name
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || null;
}

export async function notifyAdmins(title, body) {
  try {
    const admins = await prisma.user.findMany({
      where: {
        isActive: true,
        role: { in: ['ADMIN', 'SUPER_ADMIN'] },
      },
      take: 50,
      select: { id: true },
    });

    await Promise.all(
      admins.map(admin =>
        createNotification({
          userId: admin.id,
          type: 'MARKET',
          title,
          body,
        }),
      ),
    );
  } catch {
    // Admin notifications must never block the caller.
  }
}

async function notifyOwner(userId, { title, body }) {
  return createNotification({
    userId,
    type: 'MARKET',
    title,
    body,
  });
}

export async function createStoreApplication(user, input) {
  const store = await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${user.id}))`;

    const existing = await tx.marketStore.findFirst({
      where: {
        ownerUserId: user.id,
        status: { in: BLOCKING_STATUSES },
      },
      select: { id: true },
    });

    if (existing) {
      throw new AppError(
        409,
        'STORE_APPLICATION_EXISTS',
        'برای این کاربر درخواست فروشگاه فعال وجود دارد',
      );
    }

    const [sequence] = await tx.$queryRaw`SELECT nextval('market_store_code_seq')::int AS n`;
    const code = `S${sequence.n}`;

    const slug = generateStoreSlug(input.name || code);

    const createdStore = await tx.marketStore.create({
      data: {
        ...input,
        code,
        slug,
        status: 'PENDING',
        ownerUserId: user.id,
      },
      select: OWNER_SELECT,
    });

    await tx.marketStoreMember.create({
      data: {
        storeId: createdStore.id,
        userId: user.id,
        role: 'OWNER',
      },
    });

    await writeAudit(tx, {
      actor: user,
      action: 'STORE_APPLICATION_CREATED',
      entity: 'MARKET_STORE',
      entityId: createdStore.id,
      previous: null,
      next: createdStore,
    });

    return createdStore;
  });

  await notifyAdmins(
    'درخواست جدید فروشگاه',
    `درخواست فروشگاه ${store.name} ثبت شد.`,
  );

  return store;
}

export async function updateMyApplication(user, id, input) {
  const existing = await prisma.marketStore.findFirst({
    where: { id, ownerUserId: user.id },
    select: OWNER_SELECT,
  });

  if (!existing) {
    throw new AppError(404, 'STORE_NOT_FOUND', 'فروشگاه یافت نشد');
  }

  if (
    existing.status !== 'PENDING'
    && !(existing.status === 'UNDER_REVIEW' && existing.needsCorrection)
  ) {
    throw new AppError(409, 'INVALID_STORE_STATUS', 'وضعیت فروشگاه اجازه ویرایش نمی‌دهد');
  }

  const store = await prisma.$transaction(async tx => {
    const result = await tx.marketStore.updateMany({
      where: {
        id,
        ownerUserId: user.id,
        OR: [
          { status: 'PENDING' },
          { status: 'UNDER_REVIEW', needsCorrection: true },
        ],
      },
      data: {
        ...input,
        status: 'PENDING',
        needsCorrection: false,
      },
    });

    if (result.count === 0) {
      throw new AppError(409, 'INVALID_STORE_STATUS', 'وضعیت فروشگاه اجازه ویرایش نمی‌دهد');
    }

    const updatedStore = await tx.marketStore.findUnique({
      where: { id },
      select: OWNER_SELECT,
    });

    await writeAudit(tx, {
      actor: user,
      action: 'STORE_APPLICATION_UPDATED',
      entity: 'MARKET_STORE',
      entityId: id,
      previous: existing,
      next: updatedStore,
    });

    return updatedStore;
  });

  await notifyAdmins(
    'درخواست فروشگاه به‌روزرسانی شد',
    `درخواست فروشگاه ${store.name} به‌روزرسانی شد.`,
  );

  return store;
}

export async function listMyApplications(user) {
  return prisma.marketStore.findMany({
    where: { ownerUserId: user.id },
    orderBy: { createdAt: 'desc' },
    select: OWNER_SELECT,
  });
}

const TRANSITION_ERROR_MESSAGES = {
  INVALID_ACTION: 'عملیات نامعتبر است',
  FORBIDDEN_ROLE: 'شما اجازه انجام این عملیات را ندارید',
  INVALID_STATE: 'این عملیات برای وضعیت فعلی فروشگاه مجاز نیست',
  REASON_REQUIRED: 'ذکر دلیل الزامی است',
};

export async function transitionStore(actor, id, action, reason) {
  const store = await prisma.marketStore.findUnique({
    where: { id },
    select: { ...ADMIN_SELECT, ownerUserId: true },
  });

  if (!store) {
    throw new AppError(404, 'STORE_NOT_FOUND', 'فروشگاه یافت نشد');
  }

  const check = checkStoreAction({
    action,
    currentStatus: store.status,
    role: actor.role,
    reason,
  });

  if (!check.ok) {
    throw new AppError(
      check.status,
      check.code,
      TRANSITION_ERROR_MESSAGES[check.code] ?? TRANSITION_ERROR_MESSAGES.INVALID_STATE,
    );
  }

  const trimmedReason = typeof reason === 'string' && reason.trim() !== ''
    ? reason.trim()
    : null;

  const updatedStore = await prisma.$transaction(async tx => {
    const result = await tx.marketStore.updateMany({
      where: { id, status: store.status },
      data: {
        status: check.def.to,
        needsCorrection: check.def.needsCorrection,
        reviewNote: trimmedReason,
        reviewedAt: new Date(),
        reviewedById: actor.id,
      },
    });

    if (result.count === 0) {
      throw new AppError(409, 'INVALID_STATE', 'وضعیت فروشگاه تغییر کرده است');
    }

    await recomputeForStore(tx, id);

    const next = await tx.marketStore.findUnique({
      where: { id },
      select: ADMIN_SELECT,
    });

    await writeAudit(tx, {
      actor,
      action: `STORE_${String(action).toUpperCase()}`,
      entity: 'MARKET_STORE',
      entityId: id,
      previous: store,
      next,
      reason: trimmedReason,
    });

    return next;
  });

  await notifyOwner(
    store.ownerUserId,
    storeNotification(action, updatedStore.name, trimmedReason),
  );

  return updatedStore;
}

const ADMIN_STORE_STATUSES = [
  'PENDING',
  'UNDER_REVIEW',
  'APPROVED',
  'REJECTED',
  'SUSPENDED',
  'RESTRICTED',
  'CLOSED',
];
const PRICE_UPDATE_MODES = ['SELLER_REQUEST', 'PRICE_LOCKED', 'SUPPORT_MANAGED'];

export async function listStoresAdmin({ status, q, page, limit } = {}) {
  const where = {};

  if (ADMIN_STORE_STATUSES.includes(status)) {
    where.status = status;
  }

  const search = typeof q === 'string' ? q.trim().slice(0, 120) : '';
  if (search) {
    where.OR = [
      { name: { contains: search, mode: 'insensitive' } },
      { code: { contains: search, mode: 'insensitive' } },
      { managerName: { contains: search, mode: 'insensitive' } },
      { phone: { contains: search, mode: 'insensitive' } },
      { owner: { email: { contains: search, mode: 'insensitive' } } },
    ];
  }

  const { page: safePage, limit: safeLimit, skip } = parsePagination({ page, limit });

  const [items, total] = await Promise.all([
    prisma.marketStore.findMany({
      where,
      select: ADMIN_SELECT,
      orderBy: { createdAt: 'desc' },
      skip,
      take: safeLimit,
    }),
    prisma.marketStore.count({ where }),
  ]);

  return { items, page: safePage, limit: safeLimit, total };
}

export async function getStoreAdmin(id) {
  const store = await prisma.marketStore.findUnique({
    where: { id },
    select: ADMIN_SELECT,
  });

  if (!store) {
    throw new AppError(404, 'STORE_NOT_FOUND', 'فروشگاه یافت نشد');
  }

  const auditEntries = await prisma.marketAuditLog.findMany({
    where: { entity: 'MARKET_STORE', entityId: id },
    orderBy: { createdAt: 'desc' },
    take: 10,
    select: {
      id: true,
      action: true,
      actorRole: true,
      reason: true,
      createdAt: true,
    },
  });

  return { ...store, auditEntries };
}

export async function setPriceUpdateMode(actor, id, mode, reason) {
  if (!PRICE_UPDATE_MODES.includes(mode)) {
    throw new AppError(400, 'INVALID_PRICE_MODE', 'حالت قیمتگذاری نامعتبر است');
  }

  const trimmedReason = typeof reason === 'string' ? reason.trim() : '';
  if (trimmedReason.length < 3) {
    throw new AppError(400, 'INVALID_REASON', 'ذکر دلیل (حداقل ۳ نویسه) الزامی است');
  }

  const store = await prisma.marketStore.findUnique({
    where: { id },
    select: { id: true, priceUpdateMode: true },
  });

  if (!store) {
    throw new AppError(404, 'STORE_NOT_FOUND', 'فروشگاه یافت نشد');
  }

  const updatedStore = await prisma.$transaction(async tx => {
    const updated = await tx.marketStore.update({
      where: { id },
      data: { priceUpdateMode: mode },
      select: ADMIN_SELECT,
    });

    await writeAudit(tx, {
      actor,
      action: 'STORE_PRICE_MODE_CHANGED',
      entity: 'MARKET_STORE',
      entityId: id,
      previous: { priceUpdateMode: store.priceUpdateMode },
      next: { priceUpdateMode: mode },
      reason: trimmedReason,
    });

    return updated;
  });

  return updatedStore;
}

export async function markStoreAsDebtor(storeId) {
  await prisma.marketStore.update({
    where: { id: storeId },
    data: { financialStatus: 'COMMISSION_PENDING' },
  });
}

/**
 * Update store commission rate.
 * Only ADMIN and SUPER_ADMIN can change this.
 * The rate is stored as Decimal(5,2) representing percentage (e.g., 5.00 for 5%).
 * SUPER_ADMIN can change any store's rate.
 * ADMIN can only change stores in their permitted provinces.
 */
export async function setCommissionRate(actor, id, rate, reason) {
  const rateNumber = Number(rate);
  if (!Number.isFinite(rateNumber) || rateNumber < 0 || rateNumber > 100) {
    throw new AppError(400, 'INVALID_COMMISSION_RATE', 'نرخ Komisyon باید بین ۰ تا ۱۰۰ باشد');
  }

  const trimmedReason = typeof reason === 'string' ? reason.trim() : '';
  if (trimmedReason.length < 3) {
    throw new AppError(400, 'INVALID_REASON', 'ذکر دلیل (حداقل ۳ نویسه) الزامی است');
  }

  const store = await prisma.marketStore.findUnique({
    where: { id },
    select: { id: true, commissionRate: true, ownerUserId: true, province: true },
  });

  if (!store) {
    throw new AppError(404, 'STORE_NOT_FOUND', 'فروشگاه یافت نشد');
  }

  // Only the store owner, admin, or super admin can update commission
  const isOwner = store.ownerUserId === actor.id;
  const isAdminOrSuper = actor.role === 'ADMIN' || actor.role === 'SUPER_ADMIN';

  if (!isOwner && !isAdminOrSuper) {
    throw new AppError(403, 'FORBIDDEN_ROLE', 'شما اجازه تغییر نرخ komisyon را ندارید');
  }

  // SUPER_ADMIN can change any store's rate; ADMIN can only change stores in their provinces
  if (actor.role === 'ADMIN' && !isOwner) {
    const storeProvince = store.province;
    const adminProvinces = actor.adminProvinces || [];
    if (!adminProvinces.includes(storeProvince)) {
      throw new AppError(403, 'PROVINCE_LIMITED', 'شما اجازه تغییر نرخ komisyon برای فروشگاه‌های خارج از استان permitido ندارید');
    }
  }

  const updatedStore = await prisma.$transaction(async tx => {
    const prevRate = store.commissionRate;
    const updated = await tx.marketStore.update({
      where: { id },
      data: { commissionRate: rateNumber },
      select: ADMIN_SELECT,
    });

    await writeAudit(tx, {
      actor,
      action: 'STORE_COMMISSION_RATE_CHANGED',
      entity: 'MARKET_STORE',
      entityId: id,
      previous: { commissionRate: prevRate },
      next: { commissionRate: rateNumber },
      reason: trimmedReason,
    });

    return updated;
  });

  return updatedStore;
}


const SELLER_DETAIL_SELECT = {
  id: true,
  code: true,
  name: true,
  slug: true,
  ownerUserId: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  submittedAt: true,
  approvedAt: true,
  approvedBy: true,
  rejectedAt: true,
  rejectedBy: true,
  rejectionReason: true,
  correctionNote: true,
  correctionRequestedAt: true,
  owner: {
    select: { id: true, name: true, email: true },
  },
};

function mapSellerListItem(store) {
  return {
    id: store.id,
    name: store.name,
    slug: store.slug,
    ownerEmail: store.owner?.email ?? null,
    ownerName: store.owner?.name ?? null,
    status: store.status,
    createdAt: store.createdAt,
    submittedAt: store.submittedAt,
  };
}

export async function listSellersAdmin({ status, page, limit } = {}) {
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 20));
  const skip = (safePage - 1) * safeLimit;

  const where = {};
  if (['PENDING', 'APPROVED', 'REJECTED', 'NEEDS_CORRECTION'].includes(status)) {
    where.status = status;
  }

  const [items, total] = await Promise.all([
    prisma.marketStore.findMany({
      where,
      select: SELLER_DETAIL_SELECT,
      orderBy: { submittedAt: 'desc' },
      skip,
      take: safeLimit,
    }),
    prisma.marketStore.count({ where }),
  ]);

  return {
    items: items.map(mapSellerListItem),
    total,
    page: safePage,
    limit: safeLimit,
  };
}

export async function getSellerAdmin(id) {
  const store = await prisma.marketStore.findUnique({
    where: { id },
    select: SELLER_DETAIL_SELECT,
  });
  if (!store) {
    throw new AppError(404, 'STORE_NOT_FOUND', 'فروشگاه یافت نشد');
  }
  return store;
}

export async function approveSeller(actor, id) {
  const store = await prisma.marketStore.findUnique({
    where: { id },
    select: { id: true, status: true },
  });
  if (!store) {
    throw new AppError(404, 'STORE_NOT_FOUND', 'فروشگاه یافت نشد');
  }
  if (store.status === 'APPROVED') {
    throw new AppError(409, 'CONFLICT', 'Store is already approved');
  }
  if (!['PENDING', 'NEEDS_CORRECTION'].includes(store.status)) {
    throw new AppError(409, 'CONFLICT', 'Store cannot be approved in its current status');
  }

  return prisma.$transaction(async (tx) => {
    const result = await tx.marketStore.updateMany({
      where: { id, status: store.status },
      data: {
        status: 'APPROVED',
        approvedAt: new Date(),
        approvedBy: actor.id,
      },
    });
    if (result.count === 0) {
      throw new AppError(409, 'CONFLICT', 'Store status changed');
    }
    const next = await tx.marketStore.findUnique({
      where: { id },
      select: SELLER_DETAIL_SELECT,
    });
    await writeAudit(tx, {
      actor,
      action: 'APPROVE',
      entity: 'MARKET_STORE',
      entityId: id,
      previous: store,
      next,
    });
    return next;
  });
}

export async function rejectSeller(actor, id, reason) {
  const trimmed = typeof reason === 'string' ? reason.trim() : '';
  if (trimmed.length < 10) {
    throw new AppError(400, 'BAD_REQUEST', 'Reason must be at least 10 characters');
  }

  const store = await prisma.marketStore.findUnique({
    where: { id },
    select: { id: true, status: true },
  });
  if (!store) {
    throw new AppError(404, 'STORE_NOT_FOUND', 'فروشگاه یافت نشد');
  }
  if (!['PENDING', 'NEEDS_CORRECTION', 'UNDER_REVIEW'].includes(store.status)) {
    throw new AppError(409, 'CONFLICT', 'Store cannot be rejected in its current status');
  }

  return prisma.$transaction(async (tx) => {
    const result = await tx.marketStore.updateMany({
      where: { id, status: store.status },
      data: {
        status: 'REJECTED',
        rejectedAt: new Date(),
        rejectedBy: actor.id,
        rejectionReason: trimmed,
      },
    });
    if (result.count === 0) {
      throw new AppError(409, 'CONFLICT', 'Store status changed');
    }
    const next = await tx.marketStore.findUnique({
      where: { id },
      select: SELLER_DETAIL_SELECT,
    });
    await writeAudit(tx, {
      actor,
      action: 'REJECT',
      entity: 'MARKET_STORE',
      entityId: id,
      previous: store,
      next,
      reason: trimmed,
    });
    return next;
  });
}

export async function requestCorrectionSeller(actor, id, note) {
  const trimmed = typeof note === 'string' ? note.trim() : '';
  if (trimmed.length < 10) {
    throw new AppError(400, 'BAD_REQUEST', 'Note must be at least 10 characters');
  }

  const store = await prisma.marketStore.findUnique({
    where: { id },
    select: { id: true, status: true },
  });
  if (!store) {
    throw new AppError(404, 'STORE_NOT_FOUND', 'فروشگاه یافت نشد');
  }
  if (!['PENDING', 'NEEDS_CORRECTION', 'UNDER_REVIEW'].includes(store.status)) {
    throw new AppError(409, 'CONFLICT', 'Store cannot request correction in its current status');
  }

  return prisma.$transaction(async (tx) => {
    const result = await tx.marketStore.updateMany({
      where: { id, status: store.status },
      data: {
        status: 'NEEDS_CORRECTION',
        correctionNote: trimmed,
        correctionRequestedAt: new Date(),
      },
    });
    if (result.count === 0) {
      throw new AppError(409, 'CONFLICT', 'Store status changed');
    }
    const next = await tx.marketStore.findUnique({
      where: { id },
      select: SELLER_DETAIL_SELECT,
    });
    await writeAudit(tx, {
      actor,
      action: 'REQUEST_CORRECTION',
      entity: 'MARKET_STORE',
      entityId: id,
      previous: store,
      next,
      reason: trimmed,
    });
    return next;
  });
}
