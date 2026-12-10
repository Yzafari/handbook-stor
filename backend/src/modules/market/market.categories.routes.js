import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { authorizeRoles } from '../../middlewares/role.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import asyncHandler from '../../utils/asyncHandler.util.js';
import { ok, created } from '../../utils/response.util.js';
import {
  listCategoriesAdmin,
  createCategory,
  updateCategory,
  deleteCategory,
} from './market.categories.service.js';

const router = Router();

const createCategorySchema = z.object({
  name: z.string().trim().min(1).max(120),
  parentId: z.string().min(1).nullable().optional(),
  sortOrder: z.number().int().min(0).optional(),
});

const updateCategorySchema = createCategorySchema.partial();

router.use(authenticate, authorizeRoles('ADMIN', 'SUPER_ADMIN'));

router.get(
  '/admin/categories',
  asyncHandler(async (req, res) => {
    const categories = await listCategoriesAdmin();
    return ok(res, categories);
  }),
);

router.post(
  '/admin/categories',
  validate(createCategorySchema),
  asyncHandler(async (req, res) => {
    const category = await createCategory(req.body);
    return created(res, category);
  }),
);

router.put(
  '/admin/categories/:id',
  validate(updateCategorySchema),
  asyncHandler(async (req, res) => {
    const category = await updateCategory(req.params.id, req.body);
    return ok(res, category);
  }),
);

router.delete(
  '/admin/categories/:id',
  asyncHandler(async (req, res) => {
    const result = await deleteCategory(req.params.id);
    return ok(res, result);
  }),
);

export default router;
