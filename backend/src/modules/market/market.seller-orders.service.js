import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';
import { writeAudit } from './market.audit.js';

const SHIPPABLE_SELLER_ORDER_STATUSES = ['CONFIRMED', 'PROCESSING'];

export async function shipSellerOrder(sellerUserId, sellerOrderId, trackingCode) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.marketSellerOrder.findUnique({
      where: { id: sellerOrderId },
      select: {
        id: true,
        status: true,
        shippingNote: true,
        store: { select: { ownerUserId: true } },
      },
    });

    if (!existing) {
      throw new AppError(404, 'SELLER_ORDER_NOT_FOUND', 'سفارش فروشنده یافت نشد');
    }

    if (existing.store?.ownerUserId !== sellerUserId) {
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
