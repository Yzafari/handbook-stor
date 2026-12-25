import prisma from '../../config/database.js';
import { randomUUID } from 'node:crypto';
import { AppError } from '../../utils/response.util.js';
import { createNotification } from '../../services/notification.service.js';
import { writeAudit } from './market.audit.js';
import { checkStoreAction, storeNotification } from './market.store-rules.js';
import { recomputeForStore, recomputeHasAvailable } from './market.availability.js';
import { parsePagination } from './market.logic.js';
import { normalizePersian } from '../../utils/persian-text.js';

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
  applicationItems: true,
  applicationExcelName: true,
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

function normalizePhoneDigits(value) {
  const digits = normalizePersian(String(value ?? '')).replace(/[\s\-()]/g, '');
  if (digits.startsWith('+98')) return `0${digits.slice(3)}`;
  if (digits.startsWith('0098')) return `0${digits.slice(4)}`;
  if (digits.startsWith('98') && digits.length === 12) return `0${digits.slice(2)}`;
  if (digits.startsWith('9') && digits.length === 10) return `0${digits}`;
  return digits;
}

function normalizeStoreFields(input = {}) {
  const next = { ...input };
  for (const key of ['name', 'managerName', 'province', 'city', 'address', 'description']) {
    if (typeof next[key] === 'string') next[key] = normalizePersian(next[key]);
  }
  if (typeof next.phone === 'string') next.phone = normalizePhoneDigits(next.phone);
  if (typeof next.licenseNumber === 'string') {
    next.licenseNumber = normalizePersian(next.licenseNumber).replace(/\s+/g, '');
  }
  return next;
}

export async function createStoreApplication(user, input) {
  const { items, excelFileName, ...rawStoreFields } = input ?? {};
  const storeFields = normalizeStoreFields(rawStoreFields);
  const applicationItems = Array.isArray(items)
    ? items.map((item) => ({
      ...item,
      name: normalizePersian(item?.name ?? ''),
      brand: normalizePersian(item?.brand ?? ''),
      code: normalizePersian(String(item?.code ?? '')).replace(/\s+/g, ''),
      category: normalizePersian(item?.category ?? ''),
      description: normalizePersian(item?.description ?? ''),
    }))
    : undefined;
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

    const slug = generateStoreSlug(storeFields.name || code);

    const createdStore = await tx.marketStore.create({
      data: {
        ...storeFields,
        code,
        slug,
        status: 'PENDING',
        ownerUserId: user.id,
        applicationItems: applicationItems ?? undefined,
        applicationExcelName: excelFileName || null,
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

export async function updateMyApplication(user, id, rawInput) {
  const { items, excelFileName, ...rawStoreFields } = rawInput ?? {};
  const normalizedFields = normalizeStoreFields(rawStoreFields);
  const input = {
    ...normalizedFields,
    ...(Array.isArray(items)
      ? {
        applicationItems: items.map((item) => ({
          ...item,
          name: normalizePersian(item?.name ?? ''),
          brand: normalizePersian(item?.brand ?? ''),
          code: normalizePersian(String(item?.code ?? '')).replace(/\s+/g, ''),
          category: normalizePersian(item?.category ?? ''),
          description: normalizePersian(item?.description ?? ''),
        })),
        applicationExcelName: excelFileName || null,
      }
      : {}),
  };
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

  const search = typeof q === 'string' ? normalizePersian(q).trim().slice(0, 120) : '';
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
  managerName: true,
  phone: true,
  province: true,
  city: true,
  address: true,
  description: true,
  licenseNumber: true,
  documents: true,
  applicationItems: true,
  applicationExcelName: true,
  rejectionReason: true,
  createdAt: true,
  updatedAt: true,
  submittedAt: true,
  approvedAt: true,
  approvedBy: true,
  rejectedAt: true,
  rejectedBy: true,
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
    select: { id: true, status: true, name: true, ownerUserId: true, applicationItems: true },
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
        reviewNote: null,
        needsCorrection: false,
      },
    });
    if (result.count === 0) {
      throw new AppError(409, 'CONFLICT', 'Store status changed');
    }
    const published = await publishApplicationItems(tx, store, store.applicationItems, actor);
    await tx.notification.create({
      data: {
        userId: store.ownerUserId,
        type: 'MARKET',
        title: 'تأیید درخواست فروشندگی',
        body: `فروشگاه «${store.name}» تأیید شد و اقلام ارسالی در بازار عمومی منتشر شد.`,
      },
    });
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
      next: { ...next, publishedItemsCount: published },
    });
    return next;
  });
}

export async function rejectSeller(actor, id, reason) {
  const trimmed = typeof reason === 'string' ? normalizePersian(reason) : '';
  if (!trimmed) {
    throw new AppError(400, 'REASON_REQUIRED', 'وارد کردن دلیل رد درخواست الزامی است.', {
      reason: 'وارد کردن دلیل رد درخواست الزامی است.',
    });
  }
  if (trimmed.length < 10) {
    throw new AppError(400, 'INVALID_REASON', 'دلیل رد باید حداقل ۱۰ نویسه باشد.', {
      reason: 'دلیل رد باید حداقل ۱۰ نویسه باشد.',
    });
  }

  const store = await prisma.marketStore.findUnique({
    where: { id },
    select: { id: true, status: true, name: true, ownerUserId: true },
  });
  if (!store) {
    throw new AppError(404, 'STORE_NOT_FOUND', 'فروشگاه یافت نشد');
  }
  if (!['PENDING', 'NEEDS_CORRECTION', 'UNDER_REVIEW'].includes(store.status)) {
    throw new AppError(409, 'CONFLICT', 'Store cannot be rejected in its current status');
  }

  const rejected = await prisma.$transaction(async (tx) => {
    const result = await tx.marketStore.updateMany({
      where: { id, status: store.status },
      data: {
        status: 'REJECTED',
        rejectedAt: new Date(),
        rejectedBy: actor.id,
        rejectionReason: trimmed,
        reviewNote: trimmed,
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

    const ticket = await createRejectionTicket(tx, store, actor, trimmed);
    await tx.notification.create({
      data: {
        userId: store.ownerUserId,
        type: 'MARKET',
        title: 'رد درخواست فروشندگی',
        body: `درخواست فروشندگی «${store.name}» رد شد. دلیل رد در تیکت‌های شما ثبت شده است.`,
      },
    });
    // The admin alert for this application is resolved now that it is rejected.
    await tx.notification.updateMany({
      where: {
        readAt: null,
        title: { in: ['درخواست جدید فروشگاه', 'درخواست فروشگاه به‌روزرسانی شد'] },
        body: { contains: store.name },
      },
      data: { readAt: new Date() },
    });
    return { next, ticketId: ticket?.id ?? null };
  });

  return { ...rejected.next, rejectionTicketId: rejected.ticketId };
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

function normalizeText(value) {
  return String(value ?? '')
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/\u064A/g, 'ی')
    .replace(/\u0643/g, 'ک')
    .replace(/\u0629/g, 'ه')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function slugifyText(value) {
  return normalizeText(value)
    .toLowerCase()
    .replace(/[^\w\u0600-\u06FF\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50) || 'category';
}

const DEFAULT_ITEM_CATEGORY = 'سایر تجهیزات شبکه';

/**
 * Publish the items a seller sent in the shop excel file when the admin
 * approves the application. Each valid item becomes a product and a listing.
 */
export async function publishApplicationItems(tx, store, items, actor) {
  if (!Array.isArray(items) || items.length === 0) return 0;

  const categories = await tx.marketCategory.findMany({ select: { id: true, name: true } });
  const categoriesByName = new Map(categories.map((category) => [normalizeText(category.name), category.id]));
  const touchedProductIds = new Set();
  let published = 0;

  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const code = String(item.code ?? '').trim();
    const name = normalizeText(item.name);
    const price = Number(item.price);
    if (!code || !name || !Number.isFinite(price) || price <= 0) continue;
    const stockRaw = Number(item.stock);
    const stock = Number.isFinite(stockRaw) ? Math.max(0, Math.trunc(stockRaw)) : 0;

    const categoryName = normalizeText(item.category) || DEFAULT_ITEM_CATEGORY;
    let categoryId = categoriesByName.get(normalizeText(categoryName));
    if (!categoryId) {
      const created = await tx.marketCategory.create({
        data: {
          name: categoryName,
          slug: `${slugifyText(categoryName)}-${randomUUID().slice(0, 6)}`,
          isActive: true,
        },
        select: { id: true },
      });
      categoryId = created.id;
      categoriesByName.set(normalizeText(categoryName), categoryId);
    }

    let product = await tx.marketProduct.findUnique({ where: { code } });
    if (product && product.ownerStoreId && product.ownerStoreId !== store.id) {
      // Never take over a product that belongs to another store.
      continue;
    }
    if (!product) {
      product = await tx.marketProduct.create({
        data: {
          code,
          name,
          brand: normalizeText(item.brand) || null,
          description: normalizeText(item.description) || null,
          categoryId,
          ownerStoreId: store.id,
          images: [],
          isActive: true,
        },
      });
    } else if (!product.ownerStoreId) {
      product = await tx.marketProduct.update({
        where: { id: product.id },
        data: { ownerStoreId: store.id },
      });
    }

    const availability = stock > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK';
    const listingData = {
      price,
      currency: 'IRT',
      priceVerified: true,
      inventoryQuantity: stock,
      minOrderQuantity: 1,
      availability,
      status: stock > 0 ? 'ACTIVE' : 'UNAVAILABLE',
      lastPriceUpdate: new Date(),
    };
    const existing = await tx.marketListing.findUnique({
      where: { productId_storeId: { productId: product.id, storeId: store.id } },
      select: { id: true },
    });
    if (existing) {
      await tx.marketListing.update({ where: { id: existing.id }, data: listingData });
    } else {
      await tx.marketListing.create({
        data: { ...listingData, productId: product.id, storeId: store.id },
      });
    }

    touchedProductIds.add(product.id);
    published += 1;
  }

  if (touchedProductIds.size > 0) {
    await recomputeHasAvailable(tx, [...touchedProductIds]);
  }
  return published;
}

/**
 * Rejecting an application always creates a system ticket that contains the
 * rejection reason, so the user sees it in the tickets screen.
 */
async function createRejectionTicket(tx, store, actor, reason) {
  const subject = `رد درخواست فروشندگی - ${store.name}`;
  const message = `درخواست فروشندگی شما بررسی شد و به دلیل زیر رد گردید:\n${reason}`;
  let trackingCode = `TKT-${new Date().getFullYear()}-${Math.floor(Math.random() * 900000) + 100000}`;
  for (let i = 0; i < 5; i += 1) {
    const exists = await tx.supportTicket.findUnique({ where: { trackingCode }, select: { id: true } });
    if (!exists) break;
    trackingCode = `TKT-${new Date().getFullYear()}-${Math.floor(Math.random() * 900000) + 100000}`;
  }
  const ticket = await tx.supportTicket.create({
    data: {
      userId: store.ownerUserId,
      subject,
      message,
      category: 'VendorApplication',
      status: 'ANSWERED',
      trackingCode,
      reply: message,
      repliedAt: new Date(),
      repliedById: actor?.id ?? null,
    },
    select: { id: true },
  });
  await tx.supportTicketMessage.create({
    data: {
      ticketId: ticket.id,
      senderType: 'Admin',
      senderId: actor?.id ?? null,
      message,
      readAt: null,
    },
  });
  return ticket;
}

/**
 * Alerts for the admin and super-admin panels: one alert per pending vendor
 * application. The badge count is the number of pending applications.
 */
export async function listAdminAlerts() {
  const [pending, count] = await Promise.all([
    prisma.marketStore.findMany({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { id: true, name: true, province: true, city: true, createdAt: true },
    }),
    prisma.marketStore.count({ where: { status: 'PENDING' } }),
  ]);

  return {
    unread_vendor_applications_count: count,
    alerts: pending.map((store) => ({
      id: `vendor-${store.id}`,
      type: 'new_vendor_application',
      title: 'درخواست فروشنده جدید',
      message: `فروشگاه «${store.name}» درخواست ثبت‌نام داده است.`,
      application_id: store.id,
      target_roles: ['ADMIN', 'SUPER_ADMIN'],
      is_read: false,
      created_at: store.createdAt,
    })),
  };
}
