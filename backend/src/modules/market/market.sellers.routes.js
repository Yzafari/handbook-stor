import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { authorizeRoles } from '../../middlewares/role.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import asyncHandler from '../../utils/asyncHandler.util.js';
import { ok } from '../../utils/response.util.js';
import * as service from './market.stores.service.js';

const idParams = z.object({ id: z.string().trim().min(1).max(128) });
const listQuery = z.object({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'NEEDS_CORRECTION']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
const reasonBody = z.object({
  reason: z.string({ message: 'وارد کردن دلیل رد درخواست الزامی است.' })
    .trim()
    .min(1, 'وارد کردن دلیل رد درخواست الزامی است.')
    .max(500),
});
const noteBody = z.object({
  note: z.string().trim().min(10).max(500),
});

const router = Router();

router.get(
  '/admin/alerts',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  asyncHandler(async (_req, res) => {
    return ok(res, await service.listAdminAlerts());
  }),
);

router.get(
  '/admin/sellers',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate({ query: listQuery }),
  asyncHandler(async (req, res) => {
    const result = await service.listSellersAdmin(req.query);
    return ok(res, result.items, undefined, {
      page: result.page,
      limit: result.limit,
      total: result.total,
    });
  }),
);

router.get(
  '/admin/sellers/:id',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate({ params: idParams }),
  asyncHandler(async (req, res) => {
    const store = await service.getSellerAdmin(req.params.id);
    return ok(res, store);
  }),
);

router.post(
  '/admin/sellers/:id/approve',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate({ params: idParams }),
  asyncHandler(async (req, res) => {
    const store = await service.approveSeller(req.user, req.params.id);
    return ok(res, store);
  }),
);

router.post(
  '/admin/sellers/:id/reject',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate({ params: idParams, body: reasonBody }),
  asyncHandler(async (req, res) => {
    const store = await service.rejectSeller(req.user, req.params.id, req.body.reason);
    return ok(res, store);
  }),
);

router.post(
  '/admin/sellers/:id/request-correction',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate({ params: idParams, body: noteBody }),
  asyncHandler(async (req, res) => {
    const store = await service.requestCorrectionSeller(req.user, req.params.id, req.body.note);
    return ok(res, store);
  }),
);

export default router;