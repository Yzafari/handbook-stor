import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';
import { writeAudit } from './market.audit.js';

const MAX_PAGE_LIMIT = 50;

function toDecimalString(value) {
  return value === null || value === undefined ? null : String(value);
}

function parsePagination({ page, limit } = {}) {
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const safeLimit = Math.min(MAX_PAGE_LIMIT, Math.max(1, Number.parseInt(limit, 10) || 20));
  return { page: safePage, limit: safeLimit, skip: (safePage - 1) * safeLimit };
}

function toSettlement(item) {
  return {
    id: item.id,
    orderId: item.orderId,
    sellerId: item.sellerId,
    sellerName: item.seller?.name ?? null,
    grossAmount: toDecimalString(item.grossAmount),
    commissionRate: toDecimalString(item.commissionRate),
    commissionAmount: toDecimalString(item.commissionAmount),
    netAmount: toDecimalString(item.netAmount),
    status: item.status,
    approvedAt: item.approvedAt,
    approvedBy: item.approvedBy,
    paidAt: item.paidAt,
    paymentRef: item.paymentRef,
    cancelReason: item.cancelReason,
    cancelledAt: item.cancelledAt,
    createdAt: item.createdAt,
  };
}

export async function listSettlementsAdmin({ status, sellerId, page, limit } = {}) {
  const { page: safePage, limit: safeLimit, skip } = parsePagination({ page, limit });
  const where = {};
  if (status) where.status = status;
  if (sellerId) where.sellerId = sellerId;

  const [rows, total] = await Promise.all([
    prisma.marketSettlement.findMany({
      where,
      include: { seller: { select: { id: true, name: true, code: true } } },
      orderBy: { createdAt: 'desc' },
      skip,
      take: safeLimit,
    }),
    prisma.marketSettlement.count({ where }),
  ]);

  return {
    items: rows.map(toSettlement),
    total,
    page: safePage,
    limit: safeLimit,
  };
}

export async function getSettlementAdmin(id) {
  const item = await prisma.marketSettlement.findUnique({
    where: { id },
    include: { seller: { select: { id: true, name: true, code: true, ownerUserId: true } } },
  });
  if (!item) throw new AppError(404, 'SETTLEMENT_NOT_FOUND', 'تسویه یافت نشد');
  return toSettlement(item);
}

export async function approveSettlement(actor, id) {
  const settlement = await prisma.marketSettlement.findUnique({ where: { id } });
  if (!settlement) throw new AppError(404, 'SETTLEMENT_NOT_FOUND', 'تسویه یافت نشد');
  if (settlement.status !== 'PENDING') {
    throw new AppError(409, 'INVALID_SETTLEMENT_STATUS', 'این تسویه در وضعیت فعلی قابل تایید نیست');
  }

  const now = new Date();
  const updated = await prisma.marketSettlement.update({
    where: { id },
    data: { status: 'APPROVED', approvedAt: now, approvedBy: actor?.id ?? null },
  });

  await writeAudit(prisma, {
    actor,
    action: 'SETTLEMENT_APPROVED',
    entity: 'MARKET_SETTLEMENT',
    entityId: id,
    previous: { status: 'PENDING' },
    next: { status: 'APPROVED' },
  });

  return { ...toSettlement(updated) };
}

export async function markSettlementPaid(actor, id, paymentRef, note = null) {
  const settlement = await prisma.marketSettlement.findUnique({
    where: { id },
    include: { seller: { select: { id: true, ownerUserId: true } } },
  });
  if (!settlement) throw new AppError(404, 'SETTLEMENT_NOT_FOUND', 'تسویه یافت نشد');
  if (settlement.status !== 'APPROVED') {
    throw new AppError(409, 'INVALID_SETTLEMENT_STATUS', 'ابتدا تسویه باید تایید شود');
  }

  const trimmedNote = typeof note === 'string' ? note.trim().slice(0, 500) : null;
  const now = new Date();

  const updated = await prisma.$transaction(async (tx) => {
    const paid = await tx.marketSettlement.update({
      where: { id },
      data: { status: 'PAID', paidAt: now, paymentRef },
    });

    await tx.marketTransaction.create({
      data: {
        userId: settlement.seller?.ownerUserId ?? null,
        sellerId: settlement.sellerId,
        orderId: settlement.orderId,
        type: 'SETTLEMENT',
        amount: settlement.netAmount,
        status: 'SUCCESS',
        gatewayRef: paymentRef,
        metadata: { settlementId: settlement.id, note: trimmedNote },
      },
    });

    await writeAudit(tx, {
      actor,
      action: 'SETTLEMENT_PAID',
      entity: 'MARKET_SETTLEMENT',
      entityId: id,
      previous: { status: 'APPROVED' },
      next: { status: 'PAID', paymentRef },
      reason: trimmedNote,
    });

    return paid;
  });

  return toSettlement(updated);
}

export async function cancelSettlement(actor, id, reason) {
  const trimmedReason = typeof reason === 'string' ? reason.trim() : '';
  if (trimmedReason.length < 10) {
    throw new AppError(400, 'INVALID_REASON', 'دلیل لغو باید حداقل ۱۰ نویسه باشد');
  }

  const settlement = await prisma.marketSettlement.findUnique({ where: { id } });
  if (!settlement) throw new AppError(404, 'SETTLEMENT_NOT_FOUND', 'تسویه یافت نشد');
  if (settlement.status !== 'PENDING') {
    throw new AppError(409, 'INVALID_SETTLEMENT_STATUS', 'این تسویه در وضعیت فعلی قابل لغو نیست');
  }

  const now = new Date();
  const updated = await prisma.marketSettlement.update({
    where: { id },
    data: { status: 'CANCELLED', cancelReason: trimmedReason, cancelledAt: now },
  });

  await writeAudit(prisma, {
    actor,
    action: 'SETTLEMENT_CANCELLED',
    entity: 'MARKET_SETTLEMENT',
    entityId: id,
    previous: { status: 'PENDING' },
    next: { status: 'CANCELLED' },
    reason: trimmedReason,
  });

  return toSettlement(updated);
}

export async function listSettlementsSeller(sellerUserId, { status, page, limit } = {}) {
  const stores = await prisma.marketStore.findMany({
    where: {
      OR: [
        { ownerUserId: sellerUserId },
        { members: { some: { userId: sellerUserId } } },
      ],
    },
    select: { id: true },
  });
  const storeIds = stores.map((s) => s.id);
  if (storeIds.length === 0) {
    return { items: [], total: 0, page: 1, limit: 20 };
  }

  const { page: safePage, limit: safeLimit, skip } = parsePagination({ page, limit });
  const where = { sellerId: { in: storeIds } };
  if (status) where.status = status;

  const [rows, total] = await Promise.all([
    prisma.marketSettlement.findMany({
      where,
      include: { seller: { select: { id: true, name: true, code: true } } },
      orderBy: { createdAt: 'desc' },
      skip,
      take: safeLimit,
    }),
    prisma.marketSettlement.count({ where }),
  ]);

  return {
    items: rows.map(toSettlement),
    total,
    page: safePage,
    limit: safeLimit,
  };
}
