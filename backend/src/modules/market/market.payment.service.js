import axios from 'axios';
import { AppError } from '../../utils/response.util.js';
import prisma from '../../config/database.js';
import { writeAudit } from './market.audit.js';
import { notifyAdmins } from './market.stores.service.js';

const GATEWAY_TIMEOUT_MS = 15000;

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

  return `${startPayBase}/${authority}`;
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
    return { success: true, refId: body.data.ref_id };
  }

  const gatewayCode = body.errors?.code;
  if (gatewayCode === -50 || gatewayCode === -51) {
    return { success: false, alreadyVerified: true };
  }

  throw new AppError(
    502,
    'PAYMENT_VERIFY_FAILED',
    'تأیید پرداخت ناموفق بود',
    { gatewayCode: gatewayCode ?? body.data?.code ?? null },
  );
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

  const result = await prisma.$transaction(async tx => {
    const paid = await tx.marketOrder.updateMany({
      where: { id: order.id, status: { not: 'PAID' } },
      data: { status: 'PAID' },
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

  // The caller must grant the subscription gift only when giftClaimed is true.
  return { success: true, giftClaimed: result.giftClaimed };
}

export async function refundOrderPayment(adminUser, orderId, reason) {
  const order = await prisma.marketOrder.findUnique({
    where: { id: orderId },
  });

  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد');
  }

  if (order.status !== 'PAID' && order.status !== 'PROCESSING') {
    throw new AppError(409, 'ORDER_NOT_REFUNDABLE', 'این سفارش قابل بازپرداخت نیست');
  }

  // TODO: replace this mock with a call to the Zarinpal refund API.
  console.info('[refund:mock]', {
    orderId,
    orderNumber: order.orderNumber,
    amount: order.grandTotal,
    reason,
  });

  const claimed = await prisma.$transaction(async tx => {
    const result = await tx.marketOrder.updateMany({
      where: { id: order.id, status: { in: ['PAID', 'PROCESSING'] } },
      data: { status: 'REFUNDED' },
    });

    if (result.count === 0) {
      return false;
    }

    await writeAudit(tx, {
      actor: adminUser,
      action: 'ORDER_REFUNDED',
      entity: 'MarketOrder',
      entityId: orderId,
      previous: { status: order.status },
      next: { status: 'REFUNDED', reason },
    });

    return true;
  });

  if (!claimed) {
    throw new AppError(409, 'ORDER_NOT_REFUNDABLE', 'این سفارش قابل بازپرداخت نیست');
  }

  await notifyAdmins(
    'بازپرداخت سفارش',
    `سفارش ${order.orderNumber} بازپرداخت شد.`,
  );

  // TODO: notify the buyer once the notification function and buyer field are confirmed.

  return { success: true };
}
