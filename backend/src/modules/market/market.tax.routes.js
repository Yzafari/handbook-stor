import { Router } from 'express';
import { z } from 'zod';
import * as taxService from './market.tax.service.js';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { authorizeRoles } from '../../middlewares/role.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import asyncHandler from '../../utils/asyncHandler.util.js';
import { ok, created } from '../../utils/response.util.js';

const router = Router();

const taxRuleBodySchema = z.object({
  name: z.string().trim().min(1, 'نام قانون مالیاتی الزامی است'),
  rateBp: z.number().int().min(0).max(10000),
  validFrom: z.coerce.date(),
  isActive: z.boolean().optional(),
});

const updateTaxRuleBodySchema = taxRuleBodySchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'حداقل یک فیلد برای به‌روزرسانی لازم است',
  });

const adminOnly = [authenticate, authorizeRoles('ADMIN', 'SUPER_ADMIN')];

router.get(
  '/admin/tax-rules',
  ...adminOnly,
  asyncHandler(async (req, res) => {
    const rules = await taxService.listTaxRules();
    return ok(res, rules);
  })
);

router.post(
  '/admin/tax-rules',
  ...adminOnly,
  validate(taxRuleBodySchema),
  asyncHandler(async (req, res) => {
    const rule = await taxService.createTaxRule(req.body);
    return created(res, rule);
  })
);

router.put(
  '/admin/tax-rules/:id',
  ...adminOnly,
  validate(updateTaxRuleBodySchema),
  asyncHandler(async (req, res) => {
    const rule = await taxService.updateTaxRule(req.params.id, req.body);
    return ok(res, rule);
  })
);

router.delete(
  '/admin/tax-rules/:id',
  ...adminOnly,
  asyncHandler(async (req, res) => {
    const rule = await taxService.deleteTaxRule(req.params.id);
    return ok(res, rule);
  })
);

export default router;
