import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middlewares/validation.middleware.js';
import * as controller from './services.controller.js';

const router = Router();

const listQuerySchema = z.object({
  category: z.string().trim().max(80).optional(),
  search: z.string().trim().max(120).optional(),
});

const idParamsSchema = z.object({
  id: z.string().trim().min(1).max(128),
});

router.get('/', validate({ query: listQuerySchema }), controller.listPublic);
router.get('/categories', controller.categories);
router.post('/:id/use', validate({ params: idParamsSchema }), controller.use);

export default router;