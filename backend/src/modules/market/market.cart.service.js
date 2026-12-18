import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';
import { computeOrderTotals } from './market.money.js';

export const MAX_CARTS = 10;
export const CART_MAX_LINES = 50;
export const DEFAULT_CART_NAME = 'سبد من';

export const LISTING_SELECT = {
  id: true,
  price: true,
  currency: true,
  priceVerified: true,
  discountPercent: true,
  inventoryQuantity: true,
  minOrderQuantity: true,
  availability: true,
  status: true,
  product: {
    select: {
      id: true,
      code: true,
      name: true,
      images: true,
      categoryId: true,
      isActive: true,
    },
  },
  store: {
    select: {
      id: true,
      code: true,
      name: true,
      status: true,
      financialStatus: true,
      province: true,
      city: true,
    },
  },
};

export function isListingOrderable(listing) {
  return (
    listing?.status === 'ACTIVE' &&
    listing.store?.status === 'APPROVED' &&
    listing.store?.financialStatus === 'ACTIVE' &&
    listing.product?.isActive === true &&
    listing.priceVerified === true &&
    listing.price !== null
  );
}

export function checkQuantity(listing, quantity) {
  if (!Number.isInteger(quantity) || quantity < 1) return 'INVALID_QUANTITY';

  const minOrderQuantity = listing.minOrderQuantity ?? 1;
  if (quantity < minOrderQuantity) return 'BELOW_MIN_ORDER';

  const inventoryQuantity = listing.inventoryQuantity ?? 0;
  if (quantity > inventoryQuantity) return 'EXCEEDS_STOCK';

  return null;
}

export async function findOwnedCart(userId, cartId) {
  const cart = await prisma.marketCart.findFirst({
    where: { id: cartId, userId },
    include: { items: true },
  });

  if (!cart) {
    throw new AppError(404, 'CART_NOT_FOUND', 'سبد خرید یافت نشد');
  }

  return cart;
}

export async function ensureDefaultCart(userId) {
  const existing = await prisma.marketCart.findFirst({
    where: { userId },
    orderBy: { createdAt: 'asc' },
    include: { items: true },
  });

  if (existing) return existing;

  return prisma.marketCart.create({
    data: { userId, name: DEFAULT_CART_NAME },
    include: { items: true },
  });
}

export async function listCarts(userId) {
  const carts = await prisma.marketCart.findMany({
    where: { userId },
    orderBy: { updatedAt: 'desc' },
    select: {
      id: true,
      name: true,
      updatedAt: true,
      items: { select: { quantity: true } },
    },
  });

  return carts.map((cart) => ({
    id: cart.id,
    name: cart.name,
    itemsCount: cart.items.reduce((sum, item) => sum + item.quantity, 0),
    linesCount: cart.items.length,
    updatedAt: cart.updatedAt,
  }));
}

export async function createCart(userId, name) {
  const trimmedName = typeof name === 'string' ? name.trim() : '';

  if (trimmedName.length < 1 || trimmedName.length > 60) {
    throw new AppError(400, 'INVALID_CART_NAME', 'نام سبد خرید باید بین ۱ تا ۶۰ نویسه باشد');
  }

  const count = await prisma.marketCart.count({ where: { userId } });

  if (count >= MAX_CARTS) {
    throw new AppError(409, 'CART_LIMIT_REACHED', 'به حداکثر تعداد سبد خرید رسیده‌اید');
  }

  try {
    return await prisma.marketCart.create({
      data: { userId, name: trimmedName },
      include: { items: true },
    });
  } catch (error) {
    if (error?.code === 'P2002') {
      throw new AppError(409, 'CART_NAME_EXISTS', 'سبد خریدی با این نام وجود دارد');
    }
    throw error;
  }
}

function validateCartName(name) {
  const trimmedName = typeof name === 'string' ? name.trim() : '';

  if (trimmedName.length < 1 || trimmedName.length > 60) {
    throw new AppError(400, 'INVALID_CART_NAME', 'نام سبد خرید باید بین ۱ تا ۶۰ نویسه باشد');
  }

  return trimmedName;
}

export async function renameCart(userId, cartId, name) {
  const trimmedName = validateCartName(name);

  await findOwnedCart(userId, cartId);

  try {
    return await prisma.marketCart.update({
      where: { id: cartId },
      data: { name: trimmedName },
      include: { items: true },
    });
  } catch (error) {
    if (error?.code === 'P2002') {
      throw new AppError(409, 'CART_NAME_EXISTS', 'سبد خریدی با این نام وجود دارد');
    }
    throw error;
  }
}

export async function deleteCart(userId, cartId) {
  await findOwnedCart(userId, cartId);

  await prisma.$transaction([
    prisma.marketCartItem.deleteMany({ where: { cartId } }),
    prisma.marketCart.delete({ where: { id: cartId } }),
  ]);

  return { deleted: true };
}

export async function getCartDetail(userId, cartId) {
  const cart = await findOwnedCart(userId, cartId);

  const items = await prisma.marketCartItem.findMany({
    where: { cartId: cart.id },
    include: { listing: { select: LISTING_SELECT } },
  });

  const lines = items.map((item) => {
    const listing = item.listing;
    const orderable = isListingOrderable(listing);
    const hasPrice = listing.priceVerified === true && listing.price !== null;

    let issue = null;
    if (!orderable) {
      issue = 'UNAVAILABLE';
    } else {
      issue = checkQuantity(listing, item.quantity) ?? null;
    }

        const discountPercent = Number(listing.discountPercent) || 0;
    const unitPrice = hasPrice ? Number(listing.price) * (1 - discountPercent / 100) : 0;
    const lineSubtotal = String(unitPrice * item.quantity);

    return {
      id: item.id,
      listingId: item.listingId,
      quantity: item.quantity,
      productId: listing.product?.id ?? null,
      productCode: listing.product?.code ?? null,
      productName: listing.product?.name ?? null,
      image: Array.isArray(listing.product?.images) ? (listing.product.images[0] ?? null) : null,
      store: listing.store,
      unitPrice: unitPrice,
      currency: listing.currency ?? 'IRR',
      lineSubtotal,
      discountPercent,
      issue,
    };
});

  const validLines = lines.filter((line) => line.issue === null);
  const taxRules = await prisma.marketTaxRule.findMany({ where: { isActive: true } });
  const totals = computeOrderTotals({ lines: validLines, taxRules });
  // Recalculate subtotal with discounts applied
  validLines.forEach((line) => {
    const discountPct = Number(line.discountPercent) || 0;
    if (discountPct > 0) {
      const discountedSubtotal = Number(line.lineSubtotal) * (1 - discountPct / 100);
      line.lineSubtotal = String(Math.round(discountedSubtotal * 100) / 100);
    }
  });

  const groupsMap = new Map();
  for (const line of lines) {
    const storeId = line.store?.id ?? null;
    if (!groupsMap.has(storeId)) {
      groupsMap.set(storeId, { store: line.store, lines: [] });
    }
    groupsMap.get(storeId).lines.push(line);
  }

  return {
    id: cart.id,
    name: cart.name,
    groups: [...groupsMap.values()],
    itemsCount: lines.reduce((sum, line) => sum + line.quantity, 0),
    itemsSubtotal: totals.itemsSubtotal,
    taxTotal: totals.taxTotal,
    taxNote: totals.taxNote,
    shippingTotal: null,
    shippingMessage: 'هزینه ارسال پس از ثبت سفارش محاسبه می‌شود',
    grandTotal: null,
    currency: lines[0]?.currency ?? 'IRR',
    hasIssues: lines.some((line) => line.issue !== null),
  };
}

export async function getDefaultCartDetail(userId) {
  const cart = await ensureDefaultCart(userId);
  return getCartDetail(userId, cart.id);
}

const QUANTITY_MESSAGES = {
  INVALID_QUANTITY: 'تعداد نامعتبر است',
  BELOW_MIN_ORDER: 'تعداد کمتر از حداقل سفارش مجاز است',
  EXCEEDS_STOCK: 'تعداد بیش از موجودی کالا است',
};

async function loadListing(listingId) {
  if (typeof listingId !== 'string' || listingId.length === 0) {
    throw new AppError(404, 'LISTING_NOT_FOUND', 'آگهی یافت نشد');
  }

  const listing = await prisma.marketListing.findUnique({
    where: { id: listingId },
    select: LISTING_SELECT,
  });

  if (!listing) {
    throw new AppError(404, 'LISTING_NOT_FOUND', 'آگهی یافت نشد');
  }

  return listing;
}

function assertQuantity(listing, quantity) {
  const code = checkQuantity(listing, quantity);
  if (code) {
    throw new AppError(400, code, QUANTITY_MESSAGES[code]);
  }
}

export async function addCartItem(userId, cartId, { listingId, quantity } = {}) {
  const cart = await findOwnedCart(userId, cartId);

  const listing = await loadListing(listingId);

  if (listing.priceVerified !== true || listing.price === null) {
    throw new AppError(400, 'PRICE_NOT_VERIFIED', 'قیمت این کالا تایید نشده است');
  }

  if (!isListingOrderable(listing)) {
    throw new AppError(400, 'LISTING_UNAVAILABLE', 'این کالا قابل سفارش نیست');
  }

  const currency = listing.currency ?? 'IRR';

  if (cart.items.length > 0) {
    const cartListings = await prisma.marketListing.findMany({
      where: { id: { in: cart.items.map((item) => item.listingId) } },
      select: { currency: true },
    });

    const mismatch = cartListings.some((cartListing) => (cartListing.currency ?? 'IRR') !== currency);
    if (mismatch) {
      throw new AppError(400, 'CURRENCY_MISMATCH', 'کالاهای این سبد با واحد پولی یکسان هستند');
    }
  }

  const existing = cart.items.find((item) => item.listingId === listing.id) ?? null;

  if (!existing && cart.items.length >= CART_MAX_LINES) {
    throw new AppError(409, 'CART_MAX_LINES_REACHED', 'تعداد اقلام این سبد به حداکثر رسیده است');
  }

  const newQuantity = (existing?.quantity ?? 0) + quantity;
  assertQuantity(listing, newQuantity);

  if (existing) {
    await prisma.marketCartItem.update({
      where: { id: existing.id },
      data: { quantity: newQuantity },
    });
  } else {
    await prisma.marketCartItem.create({
      data: { cartId: cart.id, listingId: listing.id, quantity: newQuantity },
    });
  }

  return getCartDetail(userId, cartId);
}

export async function updateCartItem(userId, cartId, itemId, quantity) {
  const cart = await findOwnedCart(userId, cartId);

  const item = cart.items.find((cartItem) => cartItem.id === itemId);
  if (!item) {
    throw new AppError(404, 'CART_ITEM_NOT_FOUND', 'قلم سبد خرید یافت نشد');
  }

  const listing = await loadListing(item.listingId);

  if (!isListingOrderable(listing)) {
    throw new AppError(400, 'LISTING_UNAVAILABLE', 'این کالا قابل سفارش نیست');
  }

  assertQuantity(listing, quantity);

  await prisma.marketCartItem.update({
    where: { id: item.id },
    data: { quantity },
  });

  return getCartDetail(userId, cartId);
}

export async function removeCartItem(userId, cartId, itemId) {
  const cart = await findOwnedCart(userId, cartId);

  const item = cart.items.find((cartItem) => cartItem.id === itemId);
  if (!item) {
    throw new AppError(404, 'CART_ITEM_NOT_FOUND', 'قلم سبد خرید یافت نشد');
  }

  await prisma.marketCartItem.delete({ where: { id: item.id } });

  return getCartDetail(userId, cartId);
}
