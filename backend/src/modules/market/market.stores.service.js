import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';
import { createNotification } from '../../services/notification.service.js';
import { writeAudit } from './market.audit.js';
import { checkStoreAction, storeNotification } from './market.store-rules.js';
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
