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

    const [sequence] = await tx.$queryRaw`
      SELECT nextval('market_store_code_seq')::int AS n
    `;
    const code = `S${sequence.n}`;

    const createdStore = await tx.marketStore.create({
      data: {
        ...input,
        code,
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
