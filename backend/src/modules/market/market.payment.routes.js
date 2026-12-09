import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middlewares/auth.middleware.js';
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

router.post(
  '/orders/:id/pay',
  authenticate,
  validate({ params: payParamsSchema }), // اصلاح شد
  asyncHandler(async (req, res) => {
    const order = await prisma.marketOrder.findFirst({
      where: { id: req.params.id, buyerId: req.user.id }, // اصلاح شد
      select: { id: true, orderNumber: true, status: true, grandTotal: true }, // اصلاح شد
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
      `پرداخت سفارش ${order.orderNumber}`, // اصلاح شد
      `${env.APP_BASE_URL}${VERIFY_PAYMENT_PATH}?orderId=${order.id}`,
    );

    // بخش paymentAuthority حذف شد چون توی دیتابیس نیست.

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

    // جستجوی سفارش فقط بر اساس id (چون فیلد paymentAuthority رو نداریم)
    const order = await prisma.marketOrder.findFirst({
      where: { id: orderId },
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