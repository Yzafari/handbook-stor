import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { authorizeRoles } from '../../middlewares/role.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import asyncHandler from '../../utils/asyncHandler.util.js';
import { ok } from '../../utils/response.util.js';
import { AppError } from '../../utils/response.util.js';
import { getMarketSettings, updateMarketSetting } from './market.settings.service.js';

const router = Router();

const updateMarketSettingSchema = z.object({
  key: z.string().min(1),
  value: z.unknown(),
});

router.get(
  '/admin/settings',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  asyncHandler(async (req, res) => {
    const settings = await getMarketSettings();
    // Only SUPER_ADMIN can see the sheet protection password.
    if (req.user.role !== 'SUPER_ADMIN') delete settings['excel.sheet.password'];
    return ok(res, settings);
  })
);

router.put(
  '/admin/settings',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate(updateMarketSettingSchema),
  asyncHandler(async (req, res) => {
    const { key, value } = req.body;
    if (key === 'excel.sheet.password' && req.user.role !== 'SUPER_ADMIN') {
      throw new AppError(403, 'FORBIDDEN', 'فقط مدیر ارشد می‌تواند پسورد محافظت شیت‌ها را تغییر دهد.');
    }
    const updated = await updateMarketSetting(key, value, req.user.id);
    return ok(res, updated);
  })
);

export default router;
