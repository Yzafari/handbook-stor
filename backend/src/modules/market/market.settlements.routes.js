import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { authorizeRoles } from '../../middlewares/role.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import asyncHandler from '../../utils/asyncHandler.util.js';
import { ok } from '../../utils/response.util.js';
import {
  listSettlementsAdmin,
  getSettlementAdmin,
  approveSettlement,
  markSettlementPaid,
  cancelSettlement,
  listSettlementsSeller,
} from './market.settlements.service.js';

const router = Router();

const idParamsSchema = z.object({ id: z.string().trim().min(1).max(128) });
const listQuerySchema = z.object({
  status: z.string().min(1).optional(),
  sellerId: z.string().min(1).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});
const sellerListQuerySchema = z.object({
  status: z.string().min(1).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});
const markPaidSchema = z.object({
  paymentRef: z.string().trim().min(4).max(128),
  note: z.string().trim().max(500).optional(),
});
const cancelSchema = z.object({
  reason: z.string().trim().min(10).max(500),
});

router.get(
  '/admin/settlements',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate({ query: listQuerySchema }),
  asyncHandler(async (req, res) => {
    const result = await listSettlementsAdmin(req.query);
    return ok(res, result);
  }),
);

router.get(
  '/admin/settlements/:id',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate({ params: idParamsSchema }),
  asyncHandler(async (req, res) => {
    const result = await getSettlementAdmin(req.params.id);
    return ok(res, result);
  }),
);

router.post(
  '/admin/settlements/:id/approve',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate({ params: idParamsSchema }),
  asyncHandler(async (req, res) => {
    const result = await approveSettlement(req.user, req.params.id);
    return ok(res, result);
  }),
);

router.post(
  '/admin/settlements/:id/mark-paid',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate({ params: idParamsSchema }),
  validate({ body: markPaidSchema }),
  asyncHandler(async (req, res) => {
    const result = await markSettlementPaid(req.user, req.params.id, req.body.paymentRef, req.body.note);
    return ok(res, result);
  }),
);

router.post(
  '/admin/settlements/:id/cancel',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate({ params: idParamsSchema }),
  validate({ body: cancelSchema }),
  asyncHandler(async (req, res) => {
    const result = await cancelSettlement(req.user, req.params.id, req.body.reason);
    return ok(res, result);
  }),
);

router.get(
  '/seller/settlements',
  authenticate,
  validate({ query: sellerListQuerySchema }),
  asyncHandler(async (req, res) => {
    const result = await listSettlementsSeller(req.user.id, req.query);
    return ok(res, result);
  }),
);

export default router;
