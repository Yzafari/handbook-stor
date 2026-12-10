import axios from 'axios';
import { AppError } from '../../utils/response.util.js';
import prisma from '../../config/database.js';
import { writeAudit } from './market.audit.js';
import { notifyAdmins } from './market.stores.service.js';
import { activateSubscription } from '../../services/subscription.service.js';

const GATEWAY_TIMEOUT_MS = 15000;
// Purchase gift duration advertised at checkout.
const GIFT_DURATION_DAYS = 180;

function getGatewayConfig() {
  const sandbox = (process.env.ZARINPAL_SANDBOX ?? 'true') !== 'false';

  return {
    merchantId: process.env.ZARINPAL_MERCHANT_ID,
    apiBase: sandbox
      ? 'https://sandbox.zarinpal.com/pg/v4/payment'
      : 'https://api.zarinpal.com/pg/v4/payment',
    startPayBase: sandbox
      ? 'https://sandbox.zarinpal.com/pg/StartPay'
      : 'https://www.zarinpal.com/pg/StartPay',
  };
}

export async function requestZarinpalPayment(orderId, amount, description, callbackUrl) {
  const { merchantId, apiBase, startPayBase } = getGatewayConfig();

  let response;
  try {
    response = await axios.post(
      `${apiBase}/request.json`,
      {
        merchant_id: merchantId,
        amount,
        callback_url: callbackUrl,
        description,
      },
      {
        headers: { accept: 'application/json' },
        timeout: GATEWAY_TIMEOUT_MS,
      },
    );
  } catch {
    throw new AppError(502, 'PAYMENT_GATEWAY_UNAVAILABLE', 'ارتباط با درگاه پرداخت برقرار نشد');
  }

  const body = response.data ?? {};
  const authority = body.data?.authority;

  if (body.data?.code !== 100 || !authority) {
    throw new AppError(
      502,
      'PAYMENT_REQUEST_FAILED',
      'ایجاد درخواست پرداخت ناموفق بود',
      { gatewayCode: body.errors?.code ?? body.data?.code ?? null },
    );
  }

  return { url: `${startPayBase}/${authority}`, authority };
}

export async function verifyZarinpalPayment(authority, amount) {
  const { merchantId, apiBase } = getGatewayConfig();

  let response;
  try {
    response = await axios.post(
      `${apiBase}/verify.json`,
      {
        merchant_id: merchantId,
        amount,
        authority,
      },
      {
        headers: { accept: 'application/json' },
        timeout: GATEWAY_TIMEOUT_MS,
      },
    );
  } catch {
    throw new AppError(502, 'PAYMENT_GATEWAY_UNAVAILABLE', 'ارتباط با درگاه پرداخت برقرار نشد');
  }

  const body = response.data ?? {};

  if (body.data?.code === 100) {
    return { success: true, refId: String(body.data.ref_id) };
  }

  if (body.data?.code === 101) {
    return {
      success: true,
      alreadyVerified: true,
      refId: body.data.ref_id != null ? String(body.data.ref_id) : null,
    };
  }

  const gatewayCode = Array.isArray(body.errors) ? body.errors[0]?.code : body.errors?.code;
  if (gatewayCode !== undefined && gatewayCode !== null) {
    return { success: false, gatewayCode };
  }

  throw new AppError(
    502,
    'PAYMENT_VERIFY_FAILED',
    'تأیید پرداخت ناموفق بود',
    { gatewayCode: body.data?.code ?? null },
  );
}

/** A paid order earns the gift only when the configured threshold is met. */
export function isGiftEligible(grandTotal, threshold) {
  const total = Number(grandTotal);
  const limit = Number(threshold);
  return Number.isFinite(total) && Number.isFinite(limit) && limit > 0 && total >= limit;
}

/**
 * Grants the 6-month gift for an order whose `giftApplied` flag is already
 * claimed. If the grant fails, the claim is released so a repeated callback or
 * the scheduled retry can try again; the failure never fails the payment.
 * Returns true when the gift is granted or not owed at all.
 */
async function grantGiftAfterClaim(order) {
  try {
    const thresholdRow = await prisma.marketSetting.findUnique({ where: { key: 'gift.threshold' } });
    const threshold = thresholdRow ? Number(thresholdRow.value) : 0;
    if (!isGiftEligible(order.grandTotal, threshold)) return true;

    const highestPlan = await prisma.plan.findFirst({
      orderBy: { price: 'desc' },
      select: { id: true },
    });
    if (!highestPlan) throw new Error('no active plan to grant');

    await activateSubscription(prisma, {
      userId: order.buyerId,
      planId: highestPlan.id,
      durationDays: GIFT_DURATION_DAYS,
    });
    return true;
  } catch (error) {
    // Release the claim so the next attempt can pick the order up again.
    await prisma.marketOrder
      .updateMany({ where: { id: order.id, giftApplied: true }, data: { giftApplied: false } })
      .catch(() => {});
    await notifyAdmins(
      'هدیه اشتراک ثبت نشد',
      `سفارش ${order.orderNumber}: ${error?.message ?? 'unknown error'}`,
    ).catch(() => {});
    return false;
  }
}

/**
 * Scheduled retry for paid orders whose gift was never granted (for example a
 * transient failure after payment). Safe to run concurrently: each order is
 * claimed with a conditional update before the grant happens.
 */
export async function retryPendingPurchaseGifts({ limit = 20 } = {}) {
  const thresholdRow = await prisma.marketSetting.findUnique({ where: { key: 'gift.threshold' } });
  const threshold = thresholdRow ? Number(thresholdRow.value) : 0;
  if (!(threshold > 0)) return 0;

  const orders = await prisma.marketOrder.findMany({
    where: { status: 'PAID', giftApplied: false, grandTotal: { gte: threshold } },
    select: { id: true, orderNumber: true, buyerId: true, grandTotal: true },
    orderBy: { paidAt: 'asc' },
    take: limit,
  });

  let granted = 0;
  for (const order of orders) {
    const claimed = await prisma.marketOrder.updateMany({
      where: { id: order.id, giftApplied: false },
      data: { giftApplied: true },
    });
    if (claimed.count !== 1) continue;
    if (await grantGiftAfterClaim(order)) granted += 1;
  }
  return granted;
}

export async function confirmOrderPayment(actor, orderId, refId) {
  const order = await prisma.marketOrder.findUnique({
    where: { id: orderId },
    include: {
      sellerOrders: { select: { id: true } },
    },
  });

  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد');
  }

  if (order.status === 'PAID') {
    return { alreadyProcessed: true };
  }

  if (order.status !== 'AWAITING_PAYMENT') {
    await prisma.$transaction(async tx => {
      await writeAudit(tx, {
        actor,
        action: 'ORDER_PAYMENT_ON_INVALID_STATUS',
        entity: 'MarketOrder',
        entityId: orderId,
        previous: { status: order.status },
        next: { refId: refId ? String(refId) : null },
      });
    });

    await notifyAdmins(
      'پرداخت روی سفارش نامعتبر',
      `برای سفارش ${order.orderNumber} پرداخت موفق ثبت شد اما سفارش در وضعیت ${order.status} است نیاز به بررسی دستی/بازپرداخت`,
    );

    throw new AppError(409, 'INVALID_ORDER_STATUS', 'وضعیت سفارش برای ثبت پرداخت معتبر نیست');
  }

  const result = await prisma.$transaction(async tx => {
    const paid = await tx.marketOrder.updateMany({
      where: { id: order.id, status: 'AWAITING_PAYMENT' },
      data: {
        status: 'PAID',
        paymentRefId: refId ? String(refId) : null,
        paidAt: new Date(),
      },
    });

    if (paid.count === 0) {
      return { claimed: false, giftClaimed: false };
    }

    await tx.marketSellerOrder.updateMany({
      where: { id: { in: order.sellerOrders.map(sellerOrder => sellerOrder.id) } },
      data: { status: 'CONFIRMED' },
    });

    // Claim the subscription gift atomically; only one caller can flip this flag.
    const gift = await tx.marketOrder.updateMany({
      where: { id: order.id, giftApplied: false },
      data: { giftApplied: true },
    });

    await writeAudit(tx, {
      actor,
      action: 'ORDER_PAID',
      entity: 'MarketOrder',
      entityId: orderId,
      previous: order,
      next: { status: 'PAID', refId, giftApplied: gift.count === 1 },
    });

    return { claimed: true, giftClaimed: gift.count === 1 };
  });

  if (!result.claimed) {
    return { alreadyProcessed: true };
  }

  await notifyAdmins(
    'پرداخت جدید',
    `سفارش ${order.orderNumber} با موفقیت پرداخت شد.`,
  );

  const giftGranted = result.giftClaimed ? await grantGiftAfterClaim(order) : false;

  return { success: true, giftClaimed: result.giftClaimed, giftGranted };
}

export async function refundOrderPayment(adminUser, orderId, reason) {
  throw new AppError(501, 'REFUND_NOT_IMPLEMENTED', 'بازپرداخت خودکار هنوز پیادهسازی نشده است');
}
