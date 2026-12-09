import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';
import { getActiveSubscription } from '../../services/subscription.service.js';
import { createNotification } from '../../services/notification.service.js';
import { notifyAdmins } from './market.stores.service.js';
import { writeAudit } from './market.audit.js';
import { isListingOrderable, checkQuantity, LISTING_SELECT } from './market.cart.service.js';
import { computeOrderTotals, normalizeIranPhone } from './market.money.js';
import { getPurchaseAccess, DEFAULT_TRIAL_DAYS } from './market.access.js';
import { MARKET_TERMS } from './market.terms.js';

function toDecimalString(value) {
  return value === null || value === undefined ? null : String(value);
}

export async function getMyPurchaseAccess(user) {
  const [activeSubscription, dbUser] = await Promise.all([
    getActiveSubscription(user.id),
    prisma.user.findUnique({
      where: { id: user.id },
      select: { createdAt: true },
    }),
  ]);

  return getPurchaseAccess({
    activeSubscription,
    createdAt: dbUser?.createdAt ?? null,
    trialDays: DEFAULT_TRIAL_DAYS,
  });
}

function toSellerOrder(sellerOrder) {
  return {
    id: sellerOrder.id,
    storeCode: sellerOrder.storeCode,
    storeName: sellerOrder.storeName,
    status: sellerOrder.status,
    itemsSubtotal: toDecimalString(sellerOrder.itemsSubtotal),
    taxTotal: toDecimalString(sellerOrder.taxTotal),
    shippingAmount: toDecimalString(sellerOrder.shippingAmount),
    items: (sellerOrder.items ?? []).map((item) => ({
      productCode: item.productCode,
      productName: item.productName,
      unitPrice: toDecimalString(item.unitPrice),
      quantity: item.quantity,
      lineSubtotal: toDecimalString(item.lineSubtotal),
    })),
  };
}

export function toBuyerOrder(order) {
  if (!order) return null;

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    code: order.orderNumber,
    status: order.status,
    currency: order.currency ?? 'IRR',
    itemsSubtotal: toDecimalString(order.itemsSubtotal),
    taxTotal: toDecimalString(order.taxTotal),
    shippingTotal: toDecimalString(order.shippingTotal),
    grandTotal: toDecimalString(order.grandTotal),
    shipProvince: order.shipProvince,
    shipCity: order.shipCity,
    buyerPhone: order.buyerPhone ?? null,
    shipAddress: order.shipAddress,
    giftApplied: order.giftApplied ?? null,
    sellerOrders: (order.sellerOrders ?? []).map(toSellerOrder),
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}

export async function createPurchaseRequest(user, input) {
  if (input?.acceptTerms !== true) {
    throw new AppError(400, 'TERMS_NOT_ACCEPTED', 'پذیرش شرایط معامله الزامی است');
  }

  const phone = normalizeIranPhone(input.phone);
  if (!phone.ok) {
    throw new AppError(400, 'INVALID_PHONE', 'شماره تلفن نامعتبر است');
  }

  const shipProvince = typeof input.shipProvince === 'string' ? input.shipProvince.trim() : '';
  const shipCity = typeof input.shipCity === 'string' ? input.shipCity.trim() : '';
  const shipAddress = typeof input.shipAddress === 'string' ? input.shipAddress.trim() : '';

  if (
    shipProvince.length < 2 ||
    shipProvince.length > 80 ||
    shipCity.length < 2 ||
    shipCity.length > 80 ||
    shipAddress.length < 10 ||
    shipAddress.length > 500
  ) {
    throw new AppError(400, 'INVALID_SHIPPING_ADDRESS', 'آدرس ارسال نامعتبر است');
  }

  const access = await getMyPurchaseAccess(user);
  if (!access.allowed) {
    throw new AppError(403, 'PURCHASE_NOT_ALLOWED', 'دسترسی خرید برای این کاربر فعال نیست');
  }

  const buyerOrder = await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'market-checkout:' + user.id}))`;

      if (typeof input.cartId !== 'string' || input.cartId.length === 0) {
        throw new AppError(404, 'CART_NOT_FOUND', 'سبد خرید یافت نشد');
      }

      const cart = await tx.marketCart.findFirst({
        where: { id: input.cartId, userId: user.id },
      });

      if (!cart) {
        throw new AppError(404, 'CART_NOT_FOUND', 'سبد خرید یافت نشد');
      }

      const items = await tx.marketCartItem.findMany({
        where: { cartId: cart.id },
        include: { listing: { select: LISTING_SELECT } },
      });

      if (items.length === 0) {
        throw new AppError(400, 'CART_EMPTY', 'سبد خرید خالی است');
      }

      const hasInvalidItem = items.some(
        (item) =>
          !isListingOrderable(item.listing) ||
          checkQuantity(item.listing, item.quantity) !== null,
      );

      if (hasInvalidItem) {
        throw new AppError(409, 'CART_INVALID', 'سبد خرید شامل اقلام نامعتبر است');
      }

      const lines = items.map((item) => ({
        lineSubtotal: String(Number(item.listing.price) * item.quantity),
        categoryId: item.listing.product?.categoryId ?? null,
      }));

      const taxRules = await tx.marketTaxRule.findMany({ where: { isActive: true } });
      const totals = computeOrderTotals({ lines, taxRules });

      const [sequence] = await tx.$queryRaw`SELECT nextval('market_order_no_seq')::int AS n`;
      const orderNumber = `GH-${sequence.n}`;

      const storeGroups = new Map();
      for (const item of items) {
        const storeId = item.listing.store.id;
        if (!storeGroups.has(storeId)) storeGroups.set(storeId, []);
        storeGroups.get(storeId).push(item);
      }

      const sellerOrders = [...storeGroups.entries()].map(([storeId, groupItems]) => {
        const groupTotals = computeOrderTotals({
          lines: groupItems.map((item) => ({
            lineSubtotal: String(Number(item.listing.price) * item.quantity),
            categoryId: item.listing.product?.categoryId ?? null,
          })),
          taxRules,
        });

        return {
          storeId,
          storeCode: groupItems[0].listing.store.code,
          storeName: groupItems[0].listing.store.name,
          itemsSubtotal: groupTotals.itemsSubtotal,
          taxTotal: groupTotals.taxTotal,
          items: {
            create: groupItems.map((item) => ({
              listingId: item.listingId,
              productId: item.listing.product.id,
              productCode: item.listing.product.code,
              productName: item.listing.product.name,
              unitPrice: String(item.listing.price),
              currency: item.listing.currency ?? 'IRR',
              quantity: item.quantity,
              lineSubtotal: String(Number(item.listing.price) * item.quantity),
            })),
          },
        };
      });

      const order = await tx.marketOrder.create({
        data: {
          orderNumber,
          status: 'AWAITING_SUPPORT',
          buyerId: user.id,
          buyerPhone: phone.value,
          companyName: input.companyName?.trim() || null,
          buyerNote: input.buyerNote?.trim() || null,
          cartName: cart.name ?? null,
          shipProvince,
          shipCity,
          shipAddress,
          termsVersion: MARKET_TERMS.version,
          termsAcceptedAt: new Date(),
          currency: items[0].listing.currency ?? 'IRR',
          itemsSubtotal: totals.itemsSubtotal,
          taxTotal: totals.taxTotal,
          shippingTotal: null,
          grandTotal: null,
          sellerOrders: { create: sellerOrders },
        },
        select: { id: true },
      });

      await tx.marketCartItem.deleteMany({ where: { cartId: cart.id } });

      await writeAudit(tx, {
        actor: user,
        action: 'ORDER_REQUEST_CREATED',
        entity: 'MARKET_ORDER',
        entityId: order.id,
        previous: null,
        next: { id: order.id, code: orderNumber, status: 'AWAITING_SUPPORT' },
      });

      const reloaded = await tx.marketOrder.findUnique({
        where: { id: order.id },
        include: {
          sellerOrders: { include: { items: true } },
        },
      });

      return toBuyerOrder(reloaded);
    },
    { timeout: 30000 },
  );

  try {
    await notifyAdmins(
      'درخواست خرید جدید',
      `درخواست خرید ${buyerOrder.code} ثبت شد.`,
    );

    await createNotification({
      userId: user.id,
      type: 'MARKET',
      title: 'درخواست خرید ثبت شد',
      body: `درخواست خرید شما با کد ${buyerOrder.code} ثبت شد و در انتظار بررسی پشتیبانی است.`,
    });
  } catch {
    // Notification failures must never block the order response.
  }

  return buyerOrder;
}

const ACTIVE_ORDER_STATUSES = ['AWAITING_SUPPORT', 'AWAITING_PAYMENT', 'PAID', 'PROCESSING', 'SHIPPED'];
const HISTORY_ORDER_STATUSES = ['DELIVERED', 'COMPLETED', 'CANCELLED', 'REJECTED', 'REFUNDED'];
const CANCELABLE_ORDER_STATUSES = ['AWAITING_SUPPORT', 'AWAITING_PAYMENT'];
const ORDER_INCLUDE = { sellerOrders: { include: { items: true } } };
const MAX_PAGE_LIMIT = 50;

export async function listMyOrders(userId, { scope, page, limit } = {}) {
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const safeLimit = Math.min(MAX_PAGE_LIMIT, Math.max(1, Number.parseInt(limit, 10) || 20));

  const statuses = scope === 'history' ? HISTORY_ORDER_STATUSES : ACTIVE_ORDER_STATUSES;
  const where = { buyerId: userId, status: { in: statuses } };

  const [orders, total] = await Promise.all([
    prisma.marketOrder.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (safePage - 1) * safeLimit,
      take: safeLimit,
      include: ORDER_INCLUDE,
    }),
    prisma.marketOrder.count({ where }),
  ]);

  return {
    items: orders.map(toBuyerOrder),
    page: safePage,
    limit: safeLimit,
    total,
  };
}

export async function getMyOrder(userId, id) {
  const order = await prisma.marketOrder.findFirst({
    where: { id, buyerId: userId },
    include: ORDER_INCLUDE,
  });

  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد');
  }

  return toBuyerOrder(order);
}

export async function cancelMyOrder(userId, id) {
  const cancelledOrder = await prisma.$transaction(async (tx) => {
    const existing = await tx.marketOrder.findFirst({
      where: { id, buyerId: userId },
      select: { id: true, orderNumber: true, status: true },
    });

    if (!existing) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد');
    }

    const result = await tx.marketOrder.updateMany({
      where: {
        id,
        buyerId: userId,
        status: { in: CANCELABLE_ORDER_STATUSES },
      },
      data: { status: 'CANCELLED' },
    });

    if (result.count === 0) {
      throw new AppError(409, 'INVALID_ORDER_STATUS', 'این سفارش در وضعیت فعلی قابل لغو نیست');
    }

    await writeAudit(tx, {
      actor: { id: userId },
      action: 'ORDER_CANCELLED_BY_BUYER',
      entity: 'MARKET_ORDER',
      entityId: id,
      previous: existing,
      next: { id, orderNumber: existing.orderNumber, status: 'CANCELLED' },
    });

    return tx.marketOrder.findUnique({
      where: { id },
      include: ORDER_INCLUDE,
    });
  });

  await notifyAdmins(
    'سفارش لغو شد',
    `سفارش ${cancelledOrder.orderNumber} توسط خریدار لغو شد.`,
  );

  return toBuyerOrder(cancelledOrder);
}

function parsePagination({ page, limit } = {}) {
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const safeLimit = Math.min(MAX_PAGE_LIMIT, Math.max(1, Number.parseInt(limit, 10) || 20));
  return { page: safePage, limit: safeLimit, skip: (safePage - 1) * safeLimit };
}

function toAdminListItem(order) {
  return {
    ...toBuyerOrder(order),
    buyerId: order.buyerId,
    buyerPhone: order.buyerPhone ?? null,
    companyName: order.companyName ?? null,
    cartName: order.cartName ?? null,
    termsVersion: order.termsVersion ?? null,
    termsAcceptedAt: order.termsAcceptedAt ?? null,
  };
}

export async function listOrdersAdmin({ status, page, limit } = {}) {
  const { page: safePage, limit: safeLimit, skip } = parsePagination({ page, limit });

  const where = status ? { status } : {};

  const [orders, total] = await Promise.all([
    prisma.marketOrder.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: safeLimit,
      include: ORDER_INCLUDE,
    }),
    prisma.marketOrder.count({ where }),
  ]);

  return {
    items: orders.map(toAdminListItem),
    page: safePage,
    limit: safeLimit,
    total,
  };
}

export async function getOrderAdmin(id) {
  const order = await prisma.marketOrder.findUnique({
    where: { id },
    include: ORDER_INCLUDE,
  });

  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد');
  }

  const buyer = await prisma.user.findUnique({
    where: { id: order.buyerId },
    select: { name: true, email: true },
  });

  return { ...order, buyer };
}

const SHIPPING_EDITABLE_STATUSES = ['AWAITING_PAYMENT', 'PAID'];

// Accepts a non-negative whole amount (integer, or decimal with a zero fraction
// such as "100.00" from Prisma Decimal). Returns a BigInt, or null if invalid.
function toWholeAmount(value) {
  const match = /^(\d+)(?:\.0+)?$/.exec(String(value ?? '').trim());
  return match ? BigInt(match[1]) : null;
}

export async function setOrderShipping(actor, id, shippingTotal) {
  const shipping = toWholeAmount(shippingTotal);
  if (shipping === null) {
    throw new AppError(400, 'INVALID_SHIPPING_TOTAL', 'هزینه ارسال نامعتبر است');
  }

  await prisma.$transaction(async (tx) => {
    const existing = await tx.marketOrder.findUnique({
      where: { id },
      select: {
        id: true,
        orderNumber: true,
        status: true,
        itemsSubtotal: true,
        taxTotal: true,
        shippingTotal: true,
        grandTotal: true,
      },
    });

    if (!existing) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد');
    }

    if (!SHIPPING_EDITABLE_STATUSES.includes(existing.status)) {
      throw new AppError(409, 'INVALID_ORDER_STATUS', 'این سفارش در وضعیت فعلی قابل تنظیم هزینه ارسال نیست');
    }

    const itemsAmount = toWholeAmount(existing.itemsSubtotal);
    const taxAmount = toWholeAmount(existing.taxTotal);
    if (itemsAmount === null || taxAmount === null) {
      throw new AppError(500, 'INVALID_ORDER_TOTALS', 'مبلغ سفارش نامعتبر است');
    }

    const grandTotal = itemsAmount + taxAmount + shipping;

    // Status is not changed here: an order stays AWAITING_PAYMENT or PAID.
    const next = {
      shippingTotal: shipping.toString(),
      grandTotal: grandTotal.toString(),
    };

    // Compare-and-set: the status must still be editable when the row is written.
    const result = await tx.marketOrder.updateMany({
      where: { id, status: { in: SHIPPING_EDITABLE_STATUSES } },
      data: next,
    });

    if (result.count === 0) {
      throw new AppError(409, 'INVALID_ORDER_STATUS', 'این سفارش در وضعیت فعلی قابل تنظیم هزینه ارسال نیست');
    }

    await writeAudit(tx, {
      actor,
      action: 'ORDER_SHIPPING_SET',
      entity: 'MARKET_ORDER',
      entityId: id,
      previous: existing,
      next: { id, orderNumber: existing.orderNumber, ...next },
    });
  });

  return getOrderAdmin(id);
}
