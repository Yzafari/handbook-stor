import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';
import { writeAudit } from './market.audit.js';
import { notifyAdmins } from './market.stores.service.js';

export async function requestPriceChange(sellerUserId, listingId, newPrice, reason) {
  const listing = await prisma.marketListing.findUnique({
    where: { id: listingId },
    include: {
      store: true,
      product: { select: { name: true } },
    },
  });

  if (!listing) {
    throw new AppError(404, 'LISTING_NOT_FOUND', 'کالا یافت نشد');
  }

  const { store } = listing;

  if (store?.ownerUserId !== sellerUserId) {
    throw new AppError(403, 'FORBIDDEN', 'دسترسی به این کالا مجاز نیست');
  }

  if (store.priceUpdateMode !== 'SELLER_REQUEST') {
    throw new AppError(409, 'PRICE_MODE_NOT_ALLOWED', 'تغییر قیمت توسط فروشنده در این حالت مجاز نیست');
  }

  await writeAudit(prisma, {
    actor: { id: sellerUserId },
    action: 'PRICE_CHANGE_REQUESTED',
    entity: 'MARKET_LISTING',
    entityId: listingId,
    next: { listingId, newPrice, reason },
  });

  await notifyAdmins(
    'درخواست تغییر قیمت',
    'فروشگاه ' + store.name + ' برای کالای ' + listing.product.name + ' قیمت جدید ' + newPrice + ' را درخواست کرده است.',
  );

  return { message: 'Price change requested successfully' };
}
