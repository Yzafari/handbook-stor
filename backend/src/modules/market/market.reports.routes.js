import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { authorizeRoles } from '../../middlewares/role.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import asyncHandler from '../../utils/asyncHandler.util.js';
import { ok } from '../../utils/response.util.js';
import { reportViolation, getFinancialStats } from './market.reports.service.js';

const router = Router();

const reportBody = z.object({
  targetType: z.string().trim().min(1).max(20),
  targetId: z.string().trim().min(1).max(128),
  reason: z.string().trim().min(3).max(500),
});

router.post(
  '/reports',
  authenticate,
  validate({ body: reportBody }),
  asyncHandler(async (req, res) => {
    const result = await reportViolation(
      req.user,
      req.body.targetType,
      req.body.targetId,
      req.body.reason,
    );
    return ok(res, result);
  }),
);

router.get(
  '/admin/reports/financial',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  asyncHandler(async (_req, res) => {
    return ok(res, await getFinancialStats());
  }),
);

export default router;
