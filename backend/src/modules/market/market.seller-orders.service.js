import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';
import { writeAudit } from './market.audit.js';
import { activateSubscription } from '../../services/subscription.service.js';

const SHIPPABLE_SELLER_ORDER_STATUSES = ['CONFIRMED', 'PROCESSING'];

function isStoreStaff(store, userId) {
  return store?.ownerUserId === userId || (store?.members?.length ?? 0) > 0;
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

    try {
      const thresholdRow = await prisma.marketSetting.findUnique({
        where: { key: 'gift.threshold' },
      });
      const threshold = thresholdRow ? Number(thresholdRow.value) : 0;

      if (threshold > 0 && Number(sellerOrder.order?.grandTotal) >= threshold) {
        const highestPlan = await prisma.plan.findFirst({
          orderBy: { price: 'desc' },
          select: { id: true },
        });

        if (highestPlan) {
          await activateSubscription(null, {
            userId: buyerUserId,
            planId: highestPlan.id,
            durationDays: 180,
          });
        }
      }
    } catch {
      // Gift subscription failures must never block delivery confirmation.
    }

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
