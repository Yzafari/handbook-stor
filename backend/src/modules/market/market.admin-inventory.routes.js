import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { authorizeRoles } from '../../middlewares/role.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import asyncHandler from '../../utils/asyncHandler.util.js';
import { ok } from '../../utils/response.util.js';
import { updateListingManually } from './market.admin-inventory.service.js';

const router = Router();

const updateListingManualSchema = z.object({
  price: z.number().nonnegative().optional(),
  inventoryQuantity: z.number().int().nonnegative().optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
});

router.put(
  '/admin/listings/:id/manual',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate(updateListingManualSchema),
  asyncHandler(async (req, res) => {
    const listing = await updateListingManually(req.user, req.params.id, req.body);
    return ok(res, listing);
  })
);

export default router;
