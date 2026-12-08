import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import asyncHandler from '../../utils/asyncHandler.util.js';
import { ok, created } from '../../utils/response.util.js';
import { MARKET_TERMS } from './market.terms.js';
import {
  getMyPurchaseAccess,
  createPurchaseRequest,
  listMyOrders,
  getMyOrder,
  cancelMyOrder,
} from './market.orders.service.js';

const router = Router();

const createOrderSchema = z.object({
  body: z.object({
    acceptTerms: z.literal(true),
    phone: z.string().min(1),
    cartId: z.string().min(1),
  }),
});

const listOrdersSchema = z.object({
  query: z.object({
    scope: z.enum(['active', 'history']).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  }),
});

router.get(
  '/terms',
  asyncHandler(async (req, res) => {
    return ok(res, MARKET_TERMS);
  }),
);

router.get(
  '/orders/access',
  authenticate,
  asyncHandler(async (req, res) => {
    const access = await getMyPurchaseAccess(req.user);
    return ok(res, access);
  }),
);

router.post(
  '/orders',
  authenticate,
  validate(createOrderSchema),
  asyncHandler(async (req, res) => {
    const order = await createPurchaseRequest(req.user, req.body);
    return created(res, order);
  }),
);

router.get(
  '/orders/my',
  authenticate,
  validate(listOrdersSchema),
  asyncHandler(async (req, res) => {
    const result = await listMyOrders(req.user.id, req.query);
    return ok(res, result);
  }),
);

router.get(
  '/orders/:id',
  authenticate,
  asyncHandler(async (req, res) => {
    const order = await getMyOrder(req.user.id, req.params.id);
    return ok(res, order);
  }),
);

router.post(
  '/orders/:id/cancel',
  authenticate,
  asyncHandler(async (req, res) => {
    const order = await cancelMyOrder(req.user.id, req.params.id);
    return ok(res, order);
  }),
);

export default router;
