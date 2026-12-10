import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';
import { getActiveSubscription } from '../../services/subscription.service.js';
import { createNotification } from '../../services/notification.service.js';
import { notifyAdmins } from './market.stores.service.js';
import { writeAudit } from './market.audit.js';
import { isListingOrderable, checkQuantity, LISTING_SELECT } from './market.cart.service.js';
import { computeOrderTotals, normalizeIranPhone, commissionRateBpFromPercent } from './market.money.js';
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

/**
 * Sums cart/order lines per listing, sorted by id so concurrent checkouts always
 * lock rows in the same order. Invalid lines are ignored here; they are already
 * rejected by checkQuantity before this runs.
 */
export function aggregateListingQuantities(items = []) {
  const totals = new Map();
  for (const item of items) {
    const listingId = item?.listingId;
    const quantity = Number(item?.quantity);
    if (typeof listingId !== 'string' || !listingId) continue;
    if (!Number.isInteger(quantity) || quantity < 1) continue;
    totals.set(listingId, (totals.get(listingId) ?? 0) + quantity);
  }
  return [...totals.entries()]
    .map(([listingId, quantity]) => ({ listingId, quantity }))
    .sort((a, b) => a.listingId.localeCompare(b.listingId));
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

      // Reserve stock before creating the order. The conditional update is the
      // concurrency guard (two buyers cannot both take the last unit); if any
      // line fails, the transaction rolls back every earlier reservation.
      for (const { listingId, quantity } of aggregateListingQuantities(items)) {
        const reserved = await tx.marketListing.updateMany({
          where: { id: listingId, inventoryQuantity: { gte: quantity } },
          data: { inventoryQuantity: { decrement: quantity } },
        });
        if (reserved.count !== 1) {
          throw new AppError(409, 'INSUFFICIENT_STOCK', 'موجودی یکی از اقلام سبد خرید کافی نیست');
        }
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

      // Snapshot the commission at order time so later store-rate changes cannot
      // rewrite the financial history of an existing order.
      const storeRates = await tx.marketStore.findMany({
        where: { id: { in: [...storeGroups.keys()] } },
        select: { id: true, commissionRate: true },
      });
      const commissionByStore = new Map(
        storeRates.map((store) => [store.id, commissionRateBpFromPercent(store.commissionRate)]),
      );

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
          commissionRateBp: commissionByStore.get(storeId) ?? 0,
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
// Buyers may withdraw only before support confirms the order. Once it is
// AWAITING_PAYMENT a gateway payment may already be in flight, so cancelling
// there would release the stock while the money still arrives.
const CANCELABLE_ORDER_STATUSES = ['AWAITING_SUPPORT'];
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

    // Cancellation releases the stock that was reserved at checkout. Increment is
    // unconditional: the reservation already succeeded, so the units are ours.
    const reservedItems = await tx.marketOrderItem.findMany({
      where: { sellerOrder: { orderId: id } },
      select: { listingId: true, quantity: true },
    });
    for (const { listingId, quantity } of aggregateListingQuantities(reservedItems)) {
      await tx.marketListing.updateMany({
        where: { id: listingId },
        data: { inventoryQuantity: { increment: quantity } },
      });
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

// Support can reject only a request it has not confirmed yet. After that the
// order is either awaiting payment or already paid, so rejection must not
// silently release reserved stock.
const REJECTABLE_ORDER_STATUSES = ['AWAITING_SUPPORT'];

export async function rejectOrderAdmin(actor, id, reason) {
  const trimmedReason = typeof reason === 'string' ? reason.trim() : '';
  if (trimmedReason.length < 3 || trimmedReason.length > 500) {
    throw new AppError(400, 'INVALID_REASON', 'دلیل رد سفارش باید بین ۳ تا ۵۰۰ نویسه باشد');
  }

  const rejectedOrder = await prisma.$transaction(async (tx) => {
    const existing = await tx.marketOrder.findUnique({
      where: { id },
      select: { id: true, orderNumber: true, status: true },
    });

    if (!existing) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد');
    }

    const result = await tx.marketOrder.updateMany({
      where: { id, status: { in: REJECTABLE_ORDER_STATUSES } },
      data: {
        status: 'REJECTED',
        reviewNote: trimmedReason,
        reviewedById: actor?.id ?? null,
      },
    });

    if (result.count === 0) {
      throw new AppError(409, 'INVALID_ORDER_STATUS', 'این سفارش در وضعیت فعلی قابل رد نیست');
    }

    // Rejection releases the units reserved at checkout, exactly like a buyer
    // cancellation does.
    const reservedItems = await tx.marketOrderItem.findMany({
      where: { sellerOrder: { orderId: id } },
      select: { listingId: true, quantity: true },
    });
    for (const { listingId, quantity } of aggregateListingQuantities(reservedItems)) {
      await tx.marketListing.updateMany({
        where: { id: listingId },
        data: { inventoryQuantity: { increment: quantity } },
      });
    }

    await writeAudit(tx, {
      actor,
      action: 'ORDER_REJECTED_BY_ADMIN',
      entity: 'MARKET_ORDER',
      entityId: id,
      previous: existing,
      next: { id, orderNumber: existing.orderNumber, status: 'REJECTED' },
      reason: trimmedReason,
    });

    return tx.marketOrder.findUnique({ where: { id }, include: ORDER_INCLUDE });
  });

  try {
    await createNotification({
      userId: rejectedOrder.buyerId,
      type: 'MARKET',
      title: 'سفارش رد شد',
      body: `درخواست خرید ${rejectedOrder.orderNumber} رد شد: ${trimmedReason}`,
    });
  } catch {
    // Notification failures must never undo a completed rejection.
  }

  return toBuyerOrder(rejectedOrder);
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

// AWAITING_SUPPORT is the review step: setting the shipping cost confirms the
// order and moves it to AWAITING_PAYMENT so the buyer can pay.
const SHIPPING_EDITABLE_STATUSES = ['AWAITING_SUPPORT', 'AWAITING_PAYMENT'];

/** Shipping may only be priced before the order is paid. */
export function isShippingEditable(status) {
  return SHIPPING_EDITABLE_STATUSES.includes(status);
}

/** Status an order should have after its shipping cost is set. */
export function nextStatusAfterShipping(currentStatus) {
  return currentStatus === 'AWAITING_SUPPORT' ? 'AWAITING_PAYMENT' : currentStatus;
}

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

    if (!isShippingEditable(existing.status)) {
      throw new AppError(409, 'INVALID_ORDER_STATUS', 'این سفارش در وضعیت فعلی قابل تنظیم هزینه ارسال نیست');
    }

    const itemsAmount = toWholeAmount(existing.itemsSubtotal);
    const taxAmount = toWholeAmount(existing.taxTotal);
    if (itemsAmount === null || taxAmount === null) {
      throw new AppError(500, 'INVALID_ORDER_TOTALS', 'مبلغ سفارش نامعتبر است');
    }

    const grandTotal = itemsAmount + taxAmount + shipping;

    // Support sets the final shipping cost, which confirms the order: it becomes
    // payable. Later edits (AWAITING_PAYMENT/PAID) keep the current status.
    const nextStatus = nextStatusAfterShipping(existing.status);
    const next = {
      shippingTotal: shipping.toString(),
      grandTotal: grandTotal.toString(),
      status: nextStatus,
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
