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

async function notifyAdmins(title, body) {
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

export async function createStoreApplication() {}

export async function listMyApplications() {}
