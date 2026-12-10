import { Router } from 'express';
import { z } from 'zod';
import asyncHandler from '../../utils/asyncHandler.util.js';
import { ok } from '../../utils/response.util.js';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { authorizeRoles } from '../../middlewares/role.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import { shipSellerOrder, confirmDeliveryByBuyer } from './market.seller-orders.service.js';

const router = Router();

const sellerOrderParamsSchema = z.object({
  id: z.string().min(1),
});

const shipSellerOrderBodySchema = z.object({
  trackingCode: z.string().min(1).max(100),
});

router.put(
  '/seller/orders/:id/ship',
  authenticate,
  authorizeRoles('SELLER', 'ADMIN', 'SUPER_ADMIN'),
  validate({ params: sellerOrderParamsSchema, body: shipSellerOrderBodySchema }),
  asyncHandler(async (req, res) => {
    const order = await shipSellerOrder(req.user.id, req.params.id, req.body.trackingCode);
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
