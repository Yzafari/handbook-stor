import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';
import { writeAudit } from './market.audit.js';

export async function updateListingManually(adminUser, listingId, { price, inventoryQuantity, status } = {}) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.marketListing.findUnique({
      where: { id: listingId },
      select: {
        id: true,
        productId: true,
        price: true,
        inventoryQuantity: true,
        status: true,
      },
    });

    if (!existing) {
      throw new AppError(404, 'LISTING_NOT_FOUND', 'لیست فروش یافت نشد');
    }

    const data = {};
    if (price !== undefined) data.price = price;
    if (inventoryQuantity !== undefined) data.inventoryQuantity = inventoryQuantity;
    if (status !== undefined) data.status = status;

    const updated = await tx.marketListing.update({
      where: { id: listingId },
      data,
    });

    if (inventoryQuantity !== undefined || status !== undefined) {
      const availableCount = await tx.marketListing.count({
        where: {
          productId: existing.productId,
          status: 'ACTIVE',
          inventoryQuantity: { gt: 0 },
        },
      });

      await tx.marketProduct.update({
        where: { id: existing.productId },
        data: { hasAvailable: availableCount > 0 },
      });
    }

    await writeAudit(tx, {
      actor: { id: adminUser.id },
      action: 'LISTING_MANUALLY_UPDATED',
      entity: 'MARKET_LISTING',
      entityId: listingId,
      previous: {
        id: existing.id,
        price: existing.price,
        inventoryQuantity: existing.inventoryQuantity,
        status: existing.status,
      },
      next: {
        id: updated.id,
        price: updated.price,
        inventoryQuantity: updated.inventoryQuantity,
        status: updated.status,
      },
    });

    return updated;
  });
}
