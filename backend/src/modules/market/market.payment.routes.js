import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { paymentLimiter } from '../../middlewares/rateLimit.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js'; // اصلاح شد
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
  id: z.string().min(1),
});

const VERIFY_PAYMENT_PATH = '/api/v1/market/orders/verify-payment';
const RESULT_PATH = '/market/payment-result';

function getOrderAmount(order) {
  const amount = Number(order.grandTotal);
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new AppError(409, 'INVALID_ORDER_AMOUNT', 'مبلغ سفارش نامعتبر است');
  }
  return amount;
}

function toRial(amount, currency) {
  const rial = currency === 'IRT' ? amount * 10 : amount;
  if (!Number.isSafeInteger(rial)) {
    throw new AppError(409, 'INVALID_ORDER_AMOUNT', 'مبلغ سفارش نامعتبر است');
  }
  return rial;
}

router.post(
  '/orders/:id/pay',
  authenticate,
  paymentLimiter,
  validate({ params: payParamsSchema }),
  asyncHandler(async (req, res) => {
    const order = await prisma.marketOrder.findFirst({
      where: { id: req.params.id, buyerId: req.user.id },
      select: { id: true, orderNumber: true, status: true, grandTotal: true, currency: true },
    });

    if (!order) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد');
    }

    if (order.status !== 'AWAITING_PAYMENT') {
      throw new AppError(409, 'INVALID_ORDER_STATUS', 'این سفارش در وضعیت فعلی قابل پرداخت نیست');
    }

    if (!env.APP_BASE_URL) {
      throw new AppError(500, 'APP_BASE_URL_MISSING', 'آدرس بازگشت پرداخت تنظیم نشده است');
    }

    const amountRial = toRial(getOrderAmount(order), order.currency);

    const { url, authority } = await requestZarinpalPayment(
      order.id,
      amountRial,
      `پرداخت سفارش ${order.orderNumber}`,
      `${env.APP_BASE_URL}${VERIFY_PAYMENT_PATH}?orderId=${order.id}`,
    );

    await prisma.marketOrder.updateMany({
      where: { id: order.id, buyerId: req.user.id, status: 'AWAITING_PAYMENT' },
      data: { paymentAuthority: authority },
    });

    return created(res, { paymentUrl: url });
  }),
);

router.get(
  '/orders/verify-payment',
  paymentLimiter,
  asyncHandler(async (req, res) => {
    const failure = () => res.redirect(`${env.FRONTEND_URL}${RESULT_PATH}?status=failed`);

    const orderId = req.query.orderId;
    const authority = req.query.Authority;
    const status = req.query.Status;

    if (
      typeof orderId !== 'string' ||
      !orderId ||
      typeof authority !== 'string' ||
      !authority
    ) {
      return failure();
    }

    if (status !== 'OK') {
      return failure();
    }

    const order = await prisma.marketOrder.findFirst({
      where: { id: orderId, paymentAuthority: authority },
      select: { id: true, grandTotal: true, currency: true, status: true },
    });

    if (!order) {
      return failure();
    }

    if (order.status === 'PAID') {
      return res.redirect(
        `${env.FRONTEND_URL}${RESULT_PATH}?status=success&orderId=${order.id}&refId=`,
      );
    }

    let result;
    try {
      result = await verifyZarinpalPayment(
        authority,
        toRial(getOrderAmount(order), order.currency),
      );
    } catch {
      return failure();
    }

    if (!result.success) {
      return failure();
    }

    const refId = result.refId ?? '';
    try {
      await confirmOrderPayment({ id: 'SYSTEM', role: 'SYSTEM' }, order.id, refId);
    } catch (err) {
      // The payment was received but the order is in an unexpected state.
      // The service has already audited and notified admins, so send the user to review.
      if (err instanceof AppError && err.code === 'INVALID_ORDER_STATUS') {
        return res.redirect(`${env.FRONTEND_URL}${RESULT_PATH}?status=review&orderId=${order.id}`);
      }
      throw err;
    }

    return res.redirect(
      `${env.FRONTEND_URL}${RESULT_PATH}?status=success&orderId=${order.id}&refId=${encodeURIComponent(refId)}`,
    );
  }),
);

export default router;
