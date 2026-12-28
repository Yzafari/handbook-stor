import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';
import { getActiveSubscription } from '../../services/subscription.service.js';
import { createNotification } from '../../services/notification.service.js';
import { notifyAdmins } from './market.stores.service.js';
import { writeAudit } from './market.audit.js';
import { isListingOrderable, checkQuantity, LISTING_SELECT } from './market.cart.service.js';
import { computeOrderTotals, normalizeIranPhone, commissionRateBpFromPercent } from './market.money.js';
import { canTransition, getAllowedTransitions, ORDER_STATES } from './market.order-state.js';
import { getPurchaseAccess } from './market.access.js';
import { getTrialDays } from './market.settings.service.js';
import { issueInvoiceForOrder } from './market.invoices.service.js';
import { MARKET_TERMS } from './market.terms.js';

function toDecimalString(value) {
  return value === null || value === undefined ? null : String(value);
}

export async function getMyPurchaseAccess(user) {
  const [activeSubscription, dbUser, trialDays] = await Promise.all([
    getActiveSubscription(user.id),
    prisma.user.findUnique({
      where: { id: user.id },
      select: { createdAt: true },
    }),
    getTrialDays(),
  ]);

  return getPurchaseAccess({
    activeSubscription,
    createdAt: dbUser?.createdAt ?? null,
    trialDays,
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
        lineSubtotal: String(Number(item.listing.price) * (1 - (Number(item.listing.discountPercent) || 0) / 100) * item.quantity),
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
            lineSubtotal: String(Number(item.listing.price) * (1 - (Number(item.listing.discountPercent) || 0) / 100) * item.quantity),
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
              lineSubtotal: String(Number(item.listing.price) * (1 - (Number(item.listing.discountPercent) || 0) / 100) * item.quantity),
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

      // Create MarketSettlement for each seller inside the same transaction.
      // Settlement is PENDING until the order is paid and the commission is settled.
      for (const [storeId, groupItems] of storeGroups.entries()) {
        const groupTotals = computeOrderTotals({
          lines: groupItems.map((item) => ({
            lineSubtotal: String(Number(item.listing.price) * (1 - (Number(item.listing.discountPercent) || 0) / 100) * item.quantity),
            categoryId: item.listing.product?.categoryId ?? null,
          })),
          taxRules,
        });

        const commissionRateBp = commissionByStore.get(storeId) ?? 0;
        const commissionRatePercent = commissionRateBp / 100;
        const grossAmount = Number(groupTotals.itemsSubtotal);
        const commissionAmount = Math.round(grossAmount * commissionRatePercent / 100);
        const netAmount = grossAmount - commissionAmount;

        await tx.marketSettlement.create({
          data: {
            sellerId: storeId,
            orderId: order.id,
            grossAmount: String(grossAmount),
            commissionRate: String(commissionRatePercent),
            commissionAmount: String(commissionAmount),
            netAmount: String(netAmount),
            status: 'PENDING',
          },
        });
      }

      // Create a MarketTransaction for the payment inside the same transaction.
      await tx.marketTransaction.create({
        data: {
          userId: user.id,
          type: 'PAYMENT',
          amount: totals.itemsSubtotal,
          status: 'SUCCESS',
          orderId: order.id,
        },
      });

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

/** Setting the shipping cost always confirms the order and makes it payable. */
export function nextStatusAfterShipping() {
  return 'AWAITING_PAYMENT';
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

export async function listUserOrders(userId, { status, page, limit } = {}) {
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const safeLimit = Math.min(50, Math.max(1, Number.parseInt(limit, 10) || 20));
  const skip = (safePage - 1) * safeLimit;

  const where = { buyerId: userId };
  if (status) where.status = status;

  const [orders, total] = await Promise.all([
    prisma.marketOrder.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: safeLimit,
      include: {
        sellerOrders: { include: { items: true, store: { select: { id: true, name: true, slug: true } } } },
      },
    }),
    prisma.marketOrder.count({ where }),
  ]);

  const items = orders.map((order) => {
    const firstSeller = order.sellerOrders?.[0] ?? null;
    const itemCount = (order.sellerOrders ?? []).reduce(
      (sum, so) => sum + (so.items?.length ?? 0),
      0,
    );
    return {
      id: order.id,
      code: order.orderNumber,
      totalAmount: order.grandTotal !== null && order.grandTotal !== undefined
        ? String(order.grandTotal)
        : String(order.itemsSubtotal),
      status: order.status,
      createdAt: order.createdAt,
      store: firstSeller?.store
        ? { id: firstSeller.store.id, name: firstSeller.store.name, slug: firstSeller.store.slug }
        : null,
      itemCount,
    };
  });

  return { items, total, page: safePage, limit: safeLimit };
}

export async function getUserOrder(userId, id) {
  const order = await prisma.marketOrder.findUnique({
    where: { id },
    include: {
      sellerOrders: { include: { items: true, store: { select: { id: true, name: true, slug: true } } } },
    },
  });

  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد');
  }
  if (order.buyerId !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'شما اجازه دسترسی به این سفارش را ندارید');
  }

  const transactions = await prisma.marketTransaction.findMany({
    where: { orderId: id },
    orderBy: { createdAt: 'desc' },
  });

  const firstSeller = order.sellerOrders?.[0] ?? null;
  const items = (order.sellerOrders ?? []).flatMap((so) =>
    (so.items ?? []).map((item) => ({
      id: item.id,
      productName: item.productName,
      quantity: item.quantity,
      unitPrice: String(item.unitPrice),
      subtotal: String(item.lineSubtotal),
    })),
  );

  return {
    id: order.id,
    code: order.orderNumber,
    status: order.status,
    totalAmount: order.grandTotal !== null && order.grandTotal !== undefined
      ? String(order.grandTotal)
      : String(order.itemsSubtotal),
    createdAt: order.createdAt,
    store: firstSeller?.store
      ? { id: firstSeller.store.id, name: firstSeller.store.name, slug: firstSeller.store.slug }
      : null,
    items,
    transactions: transactions.map((t) => ({
      id: t.id,
      type: t.type,
      amount: String(t.amount),
      status: t.status,
      createdAt: t.createdAt,
      orderId: t.orderId,
      gatewayRef: t.gatewayRef,
    })),
  };
}

export async function listUserTransactions(userId, { type, page, limit } = {}) {
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const safeLimit = Math.min(50, Math.max(1, Number.parseInt(limit, 10) || 20));
  const skip = (safePage - 1) * safeLimit;

  const where = { userId };
  if (type) where.type = type;

  const [rows, total] = await Promise.all([
    prisma.marketTransaction.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: safeLimit,
    }),
    prisma.marketTransaction.count({ where }),
  ]);

  const items = rows.map((t) => ({
    id: t.id,
    type: t.type,
    amount: String(t.amount),
    status: t.status,
    createdAt: t.createdAt,
    orderId: t.orderId,
    gatewayRef: t.gatewayRef,
  }));

  return { items, total, page: safePage, limit: safeLimit };
}

export async function transitionOrderStatus(actor, id, toStatus, note = null) {
  if (!ORDER_STATES[toStatus]) {
    throw new AppError(400, 'INVALID_STATUS', 'وضعیت سفارش نامعتبر است');
  }

  const order = await prisma.marketOrder.findUnique({
    where: { id },
    select: { id: true, orderNumber: true, status: true, buyerId: true, grandTotal: true, itemsSubtotal: true },
  });

  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد');
  }

  if (!canTransition(order.status, toStatus)) {
    throw new AppError(409, 'INVALID_TRANSITION', `Cannot transition from ${order.status} to ${toStatus}`, {
      allowed: getAllowedTransitions(order.status),
    });
  }

  const now = new Date();
  const trimmedNote = typeof note === 'string' ? note.trim().slice(0, 500) : null;

  const updated = await prisma.$transaction(async (tx) => {
    const data = {
      status: toStatus,
      statusChangedAt: now,
      statusChangedBy: actor?.id ?? null,
    };
    if (toStatus === 'SHIPPED') data.shippedAt = now;
    if (toStatus === 'DELIVERED') data.deliveredAt = now;
    if (toStatus === 'COMPLETED') data.completedAt = now;
    if (toStatus === 'CANCELLED') data.cancelledAt = now;

    await tx.marketOrder.update({
      where: { id },
      data,
    });

    if (toStatus === 'CANCELLED' || toStatus === 'REFUNDED' || toStatus === 'RETURNED') {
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
    }

    if (toStatus === 'REFUNDED' || toStatus === 'RETURNED') {
      const amount = order.grandTotal !== null && order.grandTotal !== undefined
        ? String(order.grandTotal)
        : String(order.itemsSubtotal);
      await tx.marketTransaction.create({
        data: {
          userId: order.buyerId,
          type: 'REFUND',
          amount,
          status: 'SUCCESS',
          orderId: id,
        },
      });
    }

    await tx.marketOrderStatusLog.create({
      data: {
        orderId: id,
        fromStatus: order.status,
        toStatus,
        changedBy: actor?.id ?? '',
        note: trimmedNote,
      },
    });

    await writeAudit(tx, {
      actor,
      action: 'ORDER_STATUS_CHANGED',
      entity: 'MARKET_ORDER',
      entityId: id,
      previous: { status: order.status },
      next: { status: toStatus },
      reason: trimmedNote,
    });

    return tx.marketOrder.findUnique({
      where: { id },
      include: ORDER_INCLUDE,
    });
  });

  return toBuyerOrder(updated);
}

export async function getOrderStatusHistory(id) {
  const order = await prisma.marketOrder.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد');
  }

  const items = await prisma.marketOrderStatusLog.findMany({
    where: { orderId: id },
    orderBy: { createdAt: 'desc' },
  });

  return { items };
}

export async function shipOrderBySeller(actor, sellerOrderId, { trackingCode, carrier, estimatedDelivery } = {}) {
  const sellerOrder = await prisma.marketSellerOrder.findUnique({
    where: { id: sellerOrderId },
    select: {
      id: true,
      status: true,
      orderId: true,
      store: {
        select: {
          ownerUserId: true,
          members: { where: { userId: actor?.id }, select: { id: true } },
        },
      },
    },
  });

  if (!sellerOrder) {
    throw new AppError(404, 'SELLER_ORDER_NOT_FOUND', 'سفارش فروشنده یافت نشد');
  }

  const isStaff = sellerOrder.store?.ownerUserId === actor?.id || (sellerOrder.store?.members?.length ?? 0) > 0;
  if (!isStaff) {
    throw new AppError(403, 'FORBIDDEN', 'دسترسی به این سفارش مجاز نیست');
  }

  if (!['CONFIRMED', 'PROCESSING'].includes(sellerOrder.status)) {
    throw new AppError(409, 'INVALID_ORDER_STATUS', 'این سفارش در وضعیت فعلی قابل ارسال نیست');
  }

  const order = await prisma.marketOrder.findUnique({
    where: { id: sellerOrder.orderId },
    select: { id: true, status: true },
  });

  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد');
  }

  if (!canTransition(order.status, 'SHIPPED')) {
    throw new AppError(409, 'INVALID_TRANSITION', `Cannot transition from ${order.status} to SHIPPED`, {
      allowed: getAllowedTransitions(order.status),
    });
  }

  const now = new Date();
  const est = estimatedDelivery ? new Date(estimatedDelivery) : null;

  const updated = await prisma.$transaction(async (tx) => {
    await tx.marketSellerOrder.update({
      where: { id: sellerOrderId },
      data: { status: 'SHIPPED', shippingNote: trackingCode },
    });

    await tx.marketOrder.update({
      where: { id: order.id },
      data: {
        status: 'SHIPPED',
        trackingCode,
        carrier,
        shippedAt: now,
        estimatedDelivery: est,
        statusChangedAt: now,
        statusChangedBy: actor?.id ?? null,
      },
    });

    await tx.marketOrderStatusLog.create({
      data: {
        orderId: order.id,
        fromStatus: order.status,
        toStatus: 'SHIPPED',
        changedBy: actor?.id ?? '',
        note: trackingCode,
      },
    });

    await writeAudit(tx, {
      actor,
      action: 'ORDER_SHIPPED',
      entity: 'MARKET_ORDER',
      entityId: order.id,
      previous: { status: order.status },
      next: { status: 'SHIPPED', trackingCode, carrier },
    });

    return tx.marketOrder.findUnique({ where: { id: order.id }, include: ORDER_INCLUDE });
  });

  return {
    ...toBuyerOrder(updated),
    trackingCode: updated.trackingCode,
    carrier: updated.carrier,
    shippedAt: updated.shippedAt,
    estimatedDelivery: updated.estimatedDelivery,
  };
}

export async function updateOrderTrackingByAdmin(actor, orderId, { trackingCode, carrier, estimatedDelivery } = {}) {
  const order = await prisma.marketOrder.findUnique({
    where: { id: orderId },
    select: { id: true, status: true },
  });

  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد');
  }

  const allowedStatuses = ['SHIPPED', 'DELIVERED', 'COMPLETED', 'RETURN_REQUESTED', 'RETURNED'];
  if (!allowedStatuses.includes(order.status)) {
    throw new AppError(409, 'INVALID_ORDER_STATUS', 'امکان ویرایش رهگیری در این وضعیت وجود ندارد');
  }

  const est = estimatedDelivery ? new Date(estimatedDelivery) : undefined;

  const updated = await prisma.marketOrder.update({
    where: { id: orderId },
    data: {
      trackingCode,
      carrier,
      ...(est !== undefined ? { estimatedDelivery: est } : {}),
    },
  });

  await writeAudit(prisma, {
    actor,
    action: 'ORDER_TRACKING_UPDATED',
    entity: 'MARKET_ORDER',
    entityId: orderId,
    previous: null,
    next: { trackingCode, carrier, estimatedDelivery: est ?? null },
  });

  return {
    id: updated.id,
    trackingCode: updated.trackingCode,
    carrier: updated.carrier,
    shippedAt: updated.shippedAt,
    deliveredAt: updated.deliveredAt,
    estimatedDelivery: updated.estimatedDelivery,
    status: updated.status,
  };
}

export async function deliverOrderByAdmin(actor, orderId, note = null) {
  const order = await prisma.marketOrder.findUnique({
    where: { id: orderId },
    select: { id: true, status: true },
  });

  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد');
  }

  if (order.status !== 'SHIPPED') {
    throw new AppError(409, 'INVALID_ORDER_STATUS', 'این سفارش در وضعیت فعلی قابل تحویل نیست');
  }

  const now = new Date();
  const trimmedNote = typeof note === 'string' ? note.trim().slice(0, 500) : null;

  const updated = await prisma.$transaction(async (tx) => {
    await tx.marketOrder.update({
      where: { id: orderId },
      data: {
        status: 'DELIVERED',
        deliveredAt: now,
        statusChangedAt: now,
        statusChangedBy: actor?.id ?? null,
      },
    });

    await tx.marketOrderStatusLog.create({
      data: {
        orderId,
        fromStatus: 'SHIPPED',
        toStatus: 'DELIVERED',
        changedBy: actor?.id ?? '',
        note: trimmedNote,
      },
    });

    await writeAudit(tx, {
      actor,
      action: 'ORDER_DELIVERED',
      entity: 'MARKET_ORDER',
      entityId: orderId,
      previous: { status: 'SHIPPED' },
      next: { status: 'DELIVERED' },
      reason: trimmedNote,
    });

    return tx.marketOrder.findUnique({ where: { id: orderId }, include: ORDER_INCLUDE });
  });

  return toBuyerOrder(updated);
}

export async function getUserOrderTracking(userId, orderId) {
  const order = await prisma.marketOrder.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      buyerId: true,
      status: true,
      trackingCode: true,
      carrier: true,
      shippedAt: true,
      deliveredAt: true,
      estimatedDelivery: true,
    },
  });

  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد');
  }

  if (order.buyerId !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'شما اجازه دسترسی به این سفارش را ندارید');
  }

  const history = await prisma.marketOrderStatusLog.findMany({
    where: { orderId },
    orderBy: { createdAt: 'desc' },
  });

  return {
    trackingCode: order.trackingCode,
    carrier: order.carrier,
    shippedAt: order.shippedAt,
    deliveredAt: order.deliveredAt,
    estimatedDelivery: order.estimatedDelivery,
    status: order.status,
    history,
  };
}
export async function mockPayOrder(orderId, actor = null) {
  return prisma.$transaction(async (tx) => {
    const order = await tx.marketOrder.findUnique({
      where: { id: orderId },
      include: { sellerOrders: { include: { items: true } } },
    });
    if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد.');
    if (order.status === 'PAID') throw new AppError(400, 'ORDER_ALREADY_PAID', 'این سفارش قبلاً پرداخت شده است.');

    const ref = 'SBX-' + Math.random().toString(36).slice(2, 10).toUpperCase();
    const now = new Date();
    await tx.marketOrder.update({
      where: { id: orderId },
      data: {
        status: 'PAID',
        paymentAuthority: 'sandbox',
        paymentRefId: ref,
        paidAt: now,
        statusChangedAt: now,
        statusChangedBy: actor?.id ?? null,
      },
    });

    const updated = await tx.marketOrder.findUnique({
      where: { id: orderId },
      include: { sellerOrders: { include: { items: true } }, buyer: true },
    });

    const invoice = await issueInvoiceForOrder(tx, updated);
    return { paymentReference: ref, invoiceCode: invoice.invoiceCode, orderId };
  });
}