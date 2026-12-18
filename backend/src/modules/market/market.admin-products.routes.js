import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { authorizeRoles } from '../../middlewares/role.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import asyncHandler from '../../utils/asyncHandler.util.js';
import { ok } from '../../utils/response.util.js';
import {
  toggleFeatured,
  togglePromoted,
  listAdminProducts,
} from './market.admin-products.service.js';

const router = Router();

const idParamsSchema = z.object({ id: z.string().trim().min(1).max(128) });
const toggleSchema = z.object({ isFeatured: z.boolean().optional(), isPromoted: z.boolean().optional() }).refine((v) => v.isFeatured !== undefined || v.isPromoted !== undefined, { message: 'Missing flag' });
const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
  isFeatured: z.enum(['true', 'false']).optional(),
  isPromoted: z.enum(['true', 'false']).optional(),
});

router.post(
  '/admin/products/:id/featured',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate({ params: idParamsSchema, body: z.object({ isFeatured: z.boolean() }) }),
  asyncHandler(async (req, res) => {
    const result = await toggleFeatured(req.params.id, req.body.isFeatured, req.user);
    return ok(res, result);
  })
);

router.post(
  '/admin/products/:id/promoted',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate({ params: idParamsSchema, body: z.object({ isPromoted: z.boolean() }) }),
  asyncHandler(async (req, res) => {
    const result = await togglePromoted(req.params.id, req.body.isPromoted, req.user);
    return ok(res, result);
  })
);

router.get(
  '/admin/products',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate({ query: listQuerySchema }),
  asyncHandler(async (req, res) => {
    const result = await listAdminProducts({
      ...req.query,
      isFeatured: req.query.isFeatured === 'true' ? true : (req.query.isFeatured === 'false' ? false : undefined),
      isPromoted: req.query.isPromoted === 'true' ? true : (req.query.isPromoted === 'false' ? false : undefined),
    });
    return ok(res, result);
  })
);

export default router;