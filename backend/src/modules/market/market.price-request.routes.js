import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { authorizeRoles } from '../../middlewares/role.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import asyncHandler from '../../utils/asyncHandler.util.js';
import { ok } from '../../utils/response.util.js';
import { requestPriceChange } from './market.price-request.service.js';

const router = Router();

const idParams = z.object({
  id: z.string().trim().min(1).max(128),
});

const requestPriceBody = z.object({
  newPrice: z.coerce.number().positive(),
  reason: z.string().trim().min(3).max(500),
});

router.post(
  '/seller/listings/:id/request-price',
  authenticate,
  authorizeRoles('USER', 'ADMIN', 'SUPER_ADMIN'),
  validate({ params: idParams, body: requestPriceBody }),
  asyncHandler(async (req, res) => {
    const result = await requestPriceChange(
      req.user.id,
      req.params.id,
      req.body.newPrice,
      req.body.reason,
    );
    return ok(res, result);
  }),
);

export default router;
