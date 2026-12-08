import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import asyncHandler from '../../utils/asyncHandler.util.js';
import { created, AppError } from '../../utils/response.util.js';
import prisma from '../../config/database.js';
import { env } from '../../config/env.js';
import {
  confirmOrderPayment,
  requestZarinpalPayment,
  verifyZarinpalPayment,
} from './market.payment.service.js';

const router = Router();

const payParamsSchema = z.object({
  params: z.object({
    id: z.string().min(1),
  }),
});

const VERIFY_PAYMENT_PATH = '/api/market/orders/verify-payment';
const RESULT_PATH = '/market/payment-result';

function getAuthorityFromPaymentUrl(paymentUrl) {
  return new URL(paymentUrl).pathname.split('/').pop();
}

function getOrderAmount(order) {
  const amount = Number(order.grandTotal);
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new AppError(409, 'INVALID_ORDER_AMOUNT', 'مبلغ سفارش نامعتبر است');
  }
  return amount;
}

router.post(
  '/orders/:id/pay',
  authenticate,
  validate(payParamsSchema),
  asyncHandler(async (req, res) => {
    const order = await prisma.marketOrder.findFirst({
      where: { id: req.params.id, buyerUserId: req.user.id },
      select: { id: true, code: true, status: true, grandTotal: true },
    });

    if (!order) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد');
    }

    if (order.status !== 'AWAITING_PAYMENT') {
      throw new AppError(409, 'INVALID_ORDER_STATUS', 'این سفارش در وضعیت فعلی قابل پرداخت نیست');
    }

    const amount = getOrderAmount(order);

    const paymentUrl = await requestZarinpalPayment(
      order.id,
      amount,
      `پرداخت سفارش ${order.code}`,
      `${env.APP_BASE_URL}${VERIFY_PAYMENT_PATH}?orderId=${order.id}`,
    );

    await prisma.marketOrder.update({
      where: { id: order.id },
      data: { paymentAuthority: getAuthorityFromPaymentUrl(paymentUrl) },
    });

    return created(res, { paymentUrl });
  }),
);

router.get(
  '/orders/verify-payment',
  asyncHandler(async (req, res) => {
    const failure = () => res.redirect(`${env.FRONTEND_URL}${RESULT_PATH}?status=failed`);

    const orderId = req.query.orderId;
    const authority = req.query.Authority;
    const status = req.query.Status;

    if (
      typeof orderId !== 'string' ||
      !orderId ||
      typeof authority !== 'string' ||
      !authority ||
      status !== 'OK'
    ) {
      return failure();
    }

    const order = await prisma.marketOrder.findFirst({
      where: { id: orderId, paymentAuthority: authority },
      select: { id: true, grandTotal: true },
    });

    if (!order) {
      return failure();
    }

    let result;
    try {
      result = await verifyZarinpalPayment(authority, getOrderAmount(order));
    } catch {
      return failure();
    }

    if (!result.success && !result.alreadyVerified) {
      return failure();
    }

    const refId = result.refId ?? '';
    await confirmOrderPayment({ id: 'SYSTEM', role: 'SYSTEM' }, order.id, refId);

    return res.redirect(
      `${env.FRONTEND_URL}${RESULT_PATH}?status=success&orderId=${order.id}&refId=${encodeURIComponent(refId)}`,
    );
  }),
);

export default router;
