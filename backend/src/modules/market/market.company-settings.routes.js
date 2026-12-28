import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { authorizeRoles } from '../../middlewares/role.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import asyncHandler from '../../utils/asyncHandler.util.js';
import { ok } from '../../utils/response.util.js';
import * as svc from './market.company-settings.service.js';

const router = Router();

const updateSchema = z.object({
  companyName: z.string().trim().min(1).max(120),
  address: z.string().trim().max(500).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  email: z.string().trim().max(120).optional().nullable(),
  website: z.string().trim().max(200).optional().nullable(),
  nationalId: z.string().trim().max(40).optional().nullable(),
  economicCode: z.string().trim().max(40).optional().nullable(),
  supportPhone: z.string().trim().max(40).optional().nullable(),
  vatRate: z.number().int().min(0).max(25),
  defaultTerms: z.string().trim().max(2000).optional().nullable(),
});

router.get('/company-settings/public', asyncHandler(async (_req, res) => {
  const settings = await svc.getPublicCompanySettings();
  return ok(res, settings);
}));

router.get('/admin/company-settings', authenticate, authorizeRoles('ADMIN', 'SUPER_ADMIN'), asyncHandler(async (_req, res) => {
  const settings = await svc.getCompanySettings();
  return ok(res, settings);
}));

router.put('/admin/company-settings', authenticate, authorizeRoles('SUPER_ADMIN'), validate(updateSchema), asyncHandler(async (req, res) => {
  const settings = await svc.updateCompanySettings(req.body || {});
  return ok(res, settings, 'تنظیمات شرکت ذخیره شد');
}));

export default router;