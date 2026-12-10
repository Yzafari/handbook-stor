import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import { authorizeRoles } from '../../middlewares/role.middleware.js';
import asyncHandler from '../../utils/asyncHandler.util.js';
import { ok, created } from '../../utils/response.util.js';
import { MARKET_TERMS } from './market.terms.js';
import {
  getMyPurchaseAccess,
  createPurchaseRequest,
  listMyOrders,
  getMyOrder,
  cancelMyOrder,
  listOrdersAdmin,
  getOrderAdmin,
  setOrderShipping,
  rejectOrderAdmin,
} from './market.orders.service.js';

const toAsciiDigits = (value) =>
  typeof value === 'string'
    ? value
        .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
        .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    : value;

const idParamsSchema = z.object({
  id: z.string().trim().min(1).max(128),
});

const adminListOrdersSchema = z.object({
  status: z.string().min(1).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

const setShippingSchema = z.object({
  shippingTotal: z.coerce.number().int().min(0).max(10000000000),
});

const rejectOrderSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

const router = Router();

const createOrderSchema = z.object({
  acceptTerms: z.literal(true),
  phone: z.preprocess(toAsciiDigits, z.string().trim().regex(/^09\d{9}$/)),
  cartId: z.string().trim().min(1).max(128),
  shipProvince: z.string().trim().min(2).max(80),
  shipCity: z.string().trim().min(2).max(80),
  shipAddress: z.string().trim().min(10).max(500),
  companyName: z.string().trim().max(120).optional(),
  buyerNote: z.string().trim().max(500).optional(),
});

const listOrdersSchema = z.object({
  scope: z.enum(['active', 'history']).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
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
  validate({ body: createOrderSchema }),
  asyncHandler(async (req, res) => {
    const order = await createPurchaseRequest(req.user, req.body);
    return created(res, order);
  }),
);

router.get(
  '/orders/my',
  authenticate,
  validate({ query: listOrdersSchema }),
  asyncHandler(async (req, res) => {
    const result = await listMyOrders(req.user.id, req.query);
    return ok(res, result);
  }),
);

router.get(
  '/orders/:id',
  authenticate,
  validate({ params: idParamsSchema }),
  asyncHandler(async (req, res) => {
    const order = await getMyOrder(req.user.id, req.params.id);
    return ok(res, order);
  }),
);

router.post(
  '/orders/:id/cancel',
  authenticate,
  validate({ params: idParamsSchema }),
  asyncHandler(async (req, res) => {
    const order = await cancelMyOrder(req.user.id, req.params.id);
    return ok(res, order);
  }),
);

router.get(
  '/admin/orders',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate({ query: adminListOrdersSchema }),
  asyncHandler(async (req, res) => {
    const result = await listOrdersAdmin(req.query);
    return ok(res, result);
  }),
);

router.get(
  '/admin/orders/:id',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate({ params: idParamsSchema }),
  asyncHandler(async (req, res) => {
    const order = await getOrderAdmin(req.params.id);
    return ok(res, order);
  }),
);

router.put(
  '/admin/orders/:id/shipping',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate({ params: idParamsSchema }),
  validate({ body: setShippingSchema }),
  asyncHandler(async (req, res) => {
    const order = await setOrderShipping(req.user, req.params.id, req.body.shippingTotal);
    return ok(res, order);
  }),
);

router.post(
  '/admin/orders/:id/reject',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate({ params: idParamsSchema }),
  validate({ body: rejectOrderSchema }),
  asyncHandler(async (req, res) => {
    const order = await rejectOrderAdmin(req.user, req.params.id, req.body.reason);
    return ok(res, order, 'سفارش رد شد و موجودی آزاد شد');
  }),
);

export default router;
