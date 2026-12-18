import { Router } from 'express';
import { z } from 'zod';
import asyncHandler from '../../utils/asyncHandler.util.js';
import { ok } from '../../utils/response.util.js';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import { listSellerOrders, shipSellerOrder, confirmDeliveryByBuyer } from './market.seller-orders.service.js';
import { shipOrderBySeller } from './market.orders.service.js';

const router = Router();

const sellerOrderParamsSchema = z.object({
  id: z.string().min(1),
});

const shipSellerOrderBodySchema = z.object({
  trackingCode: z.string().min(1).max(100),
});

const shipOrderBodySchema = z.object({
  trackingCode: z.string().trim().regex(/^[A-Za-z0-9-]{6,40}$/),
  carrier: z.enum(['post', 'tipax', 'snapp', 'custom']),
  estimatedDelivery: z.string().datetime().optional(),
});

const listSellerOrdersQuerySchema = z.object({
  status: z.enum(['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'DISPUTED']).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

router.get(
  '/seller/orders',
  authenticate,
  validate({ query: listSellerOrdersQuerySchema }),
  asyncHandler(async (req, res) => {
    const result = await listSellerOrders(req.user.id, req.query);
    return ok(res, result.items, undefined, {
      page: result.page,
      limit: result.limit,
      total: result.total,
    });
  }),
);

router.put(
  '/seller/orders/:id/ship',
  authenticate,
  validate({ params: sellerOrderParamsSchema, body: shipSellerOrderBodySchema }),
  asyncHandler(async (req, res) => {
    const order = await shipSellerOrder(req.user.id, req.params.id, req.body.trackingCode);
    return ok(res, order);
  }),
);

router.post(
  '/seller/orders/:id/ship',
  authenticate,
  validate({ params: sellerOrderParamsSchema, body: shipOrderBodySchema }),
  asyncHandler(async (req, res) => {
    const order = await shipOrderBySeller(req.user, req.params.id, req.body);
    return ok(res, order);
  }),
);

router.put(
  '/buyer/orders/:id/confirm-delivery',
  authenticate,
  validate({ params: sellerOrderParamsSchema }),
  asyncHandler(async (req, res) => {
    const order = await confirmDeliveryByBuyer(req.user.id, req.params.id);
    return ok(res, order);
  }),
);

export default router;
