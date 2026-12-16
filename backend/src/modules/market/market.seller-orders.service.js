import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';
import { writeAudit } from './market.audit.js';

const SHIPPABLE_SELLER_ORDER_STATUSES = ['CONFIRMED', 'PROCESSING'];
const SELLER_ORDER_STATUSES = ['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'DISPUTED'];

function isStoreStaff(store, userId) {
  return store?.ownerUserId === userId || (store?.members?.length ?? 0) > 0;
}

export async function listSellerOrders(sellerUserId, { status, page, limit } = {}) {
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const safeLimit = Math.min(50, Math.max(1, Number.parseInt(limit, 10) || 20));
  const where = {
    store: {
      OR: [
        { ownerUserId: sellerUserId },
        { members: { some: { userId: sellerUserId } } },
      ],
    },
  };
  if (status && SELLER_ORDER_STATUSES.includes(status)) where.status = status;

  const [sellerOrders, total] = await Promise.all([
    prisma.marketSellerOrder.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (safePage - 1) * safeLimit,
      take: safeLimit,
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            buyerPhone: true,
            createdAt: true,
            buyer: { select: { id: true, name: true } },
          },
        },
        items: true,
      },
    }),
    prisma.marketSellerOrder.count({ where }),
  ]);

  return {
    items: sellerOrders.map((sellerOrder) => ({
      id: sellerOrder.id,
      orderId: sellerOrder.orderId,
      orderNumber: sellerOrder.order?.orderNumber ?? null,
      buyerName: sellerOrder.order?.buyer?.name ?? null,
      buyerPhone: sellerOrder.order?.buyerPhone ?? null,
      storeCode: sellerOrder.storeCode,
      storeName: sellerOrder.storeName,
      status: sellerOrder.status,
      createdAt: sellerOrder.order?.createdAt ?? sellerOrder.createdAt,
      itemsSubtotal: String(sellerOrder.itemsSubtotal),
      taxTotal: String(sellerOrder.taxTotal),
      shippingAmount: sellerOrder.shippingAmount == null ? null : String(sellerOrder.shippingAmount),
      items: (sellerOrder.items ?? []).map((item) => ({
        productCode: item.productCode,
        productName: item.productName,
        unitPrice: String(item.unitPrice),
        quantity: item.quantity,
        lineSubtotal: String(item.lineSubtotal),
      })),
    })),
    page: safePage,
    limit: safeLimit,
    total,
  };
}

export async function shipSellerOrder(sellerUserId, sellerOrderId, trackingCode) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.marketSellerOrder.findUnique({
      where: { id: sellerOrderId },
      select: {
        id: true,
        status: true,
        shippingNote: true,
        store: {
          select: {
            ownerUserId: true,
            members: { where: { userId: sellerUserId }, select: { id: true } },
          },
        },
      },
    });

    if (!existing) {
      throw new AppError(404, 'SELLER_ORDER_NOT_FOUND', 'سفارش فروشنده یافت نشد');
    }

    if (!isStoreStaff(existing.store, sellerUserId)) {
      throw new AppError(403, 'FORBIDDEN', 'دسترسی به این سفارش مجاز نیست');
    }

    if (!SHIPPABLE_SELLER_ORDER_STATUSES.includes(existing.status)) {
      throw new AppError(409, 'INVALID_ORDER_STATUS', 'این سفارش در وضعیت فعلی قابل ارسال نیست');
    }

    const updated = await tx.marketSellerOrder.update({
      where: { id: sellerOrderId },
      data: { status: 'SHIPPED', shippingNote: trackingCode },
    });

    await writeAudit(tx, {
      actor: { id: sellerUserId },
      action: 'SELLER_ORDER_SHIPPED',
      entity: 'MARKET_SELLER_ORDER',
      entityId: sellerOrderId,
      previous: { id: existing.id, status: existing.status, shippingNote: existing.shippingNote },
      next: { id: updated.id, status: updated.status, shippingNote: updated.shippingNote },
    });

    return updated;
  });
}

export async function confirmDeliveryByBuyer(buyerUserId, sellerOrderId) {
  return prisma.$transaction(async (tx) => {
    const sellerOrder = await tx.marketSellerOrder.findUnique({
      where: { id: sellerOrderId },
      select: {
        id: true,
        status: true,
        orderId: true,
        itemsSubtotal: true,
        commissionRateBp: true,
        order: { select: { id: true, buyerId: true, grandTotal: true } },
      },
    });

    if (!sellerOrder) {
      throw new AppError(404, 'SELLER_ORDER_NOT_FOUND', 'سفارش فروشنده یافت نشد');
    }

    if (sellerOrder.order?.buyerId !== buyerUserId) {
      throw new AppError(403, 'FORBIDDEN', 'دسترسی به این سفارش مجاز نیست');
    }

    if (sellerOrder.status !== 'SHIPPED') {
      throw new AppError(409, 'INVALID_ORDER_STATUS', 'این سفارش در وضعیت فعلی قابل تحویل نیست');
    }

    const updated = await tx.marketSellerOrder.update({
      where: { id: sellerOrderId },
      data: { status: 'DELIVERED' },
    });

    const remaining = await tx.marketSellerOrder.count({
      where: { orderId: sellerOrder.orderId, status: { not: 'DELIVERED' } },
    });

    if (remaining === 0) {
      await tx.marketOrder.update({
        where: { id: sellerOrder.orderId },
        data: { status: 'COMPLETED' },
      });
    }

    const commissionAmount =
      Number(sellerOrder.itemsSubtotal) * (Number(sellerOrder.commissionRateBp || 0) / 10000);

    await writeAudit(tx, {
      actor: { id: buyerUserId },
      action: 'SELLER_SETTLEMENT_READY',
      entity: 'MARKET_SELLER_ORDER',
      entityId: sellerOrderId,
      next: {
        sellerOrderId,
        commissionAmount,
        itemsSubtotal: sellerOrder.itemsSubtotal,
      },
    });


    return updated;
  });
}

export async function settleSellerOrder(adminUser, sellerOrderId) {
  const sellerOrder = await prisma.marketSellerOrder.findUnique({
    where: { id: sellerOrderId },
    select: {
      id: true,
      status: true,
      storeId: true,
      itemsSubtotal: true,
    },
  });

  if (!sellerOrder) {
    throw new AppError(404, 'SELLER_ORDER_NOT_FOUND', 'سفارش فروشنده یافت نشد');
  }

  if (sellerOrder.status !== 'DELIVERED') {
    throw new AppError(409, 'INVALID_ORDER_STATUS', 'این سفارش در وضعیت فعلی قابل تسویه نیست');
  }

  await writeAudit(prisma, {
    actor: adminUser,
    action: 'SELLER_ORDER_SETTLED',
    entity: 'MARKET_SELLER_ORDER',
    entityId: sellerOrderId,
    next: {
      sellerOrderId,
      amount: sellerOrder.itemsSubtotal,
    },
  });

  const unsettledCount = await prisma.marketSellerOrder.count({
    where: {
      storeId: sellerOrder.storeId,
      status: 'DELIVERED',
      id: { not: sellerOrderId },
    },
  });

  if (unsettledCount === 0) {
    await prisma.marketStore.update({
      where: { id: sellerOrder.storeId },
      data: { financialStatus: 'ACTIVE' },
    });
  }

  return { message: 'Seller order settled successfully' };
}
