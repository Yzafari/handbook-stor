import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { authorizeRoles } from '../../middlewares/role.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import { z } from 'zod';
import * as controller from './market.stores.controller.js';

const router = Router();

const idParams = z.object({
  id: z.string().trim().min(1).max(128),
});

const applicationBody = z.object({
  name: z.string().trim().min(2).max(120),
  managerName: z.string().trim().min(2).max(120),
  phone: z.string().trim().regex(/^[0-9+\-\s]{7,20}$/),
  province: z.string().trim().min(2).max(60),
  city: z.string().trim().min(2).max(60),
  address: z.string().trim().min(5).max(300),
  description: z.string().trim().max(1000).optional(),
  licenseNumber: z.string().trim().max(60).optional(),
  documents: z.array(z.object({
    title: z.string().trim().min(1).max(120),
    url: z.string().trim().url().max(500).refine(value => value.startsWith('https://')),
  })).max(5).optional(),
});

const reasonBody = z.object({
  reason: z.string().trim().max(500).optional(),
});

const priceModeBody = z.object({
  mode: z.enum(['SELLER_REQUEST', 'PRICE_LOCKED', 'SUPPORT_MANAGED']),
  reason: z.string().trim().min(3).max(500),
});

const adminListQuery = z.object({
  status: z.enum([
    'PENDING',
    'UNDER_REVIEW',
    'APPROVED',
    'REJECTED',
    'SUSPENDED',
    'RESTRICTED',
    'CLOSED',
  ]).optional(),
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

router.post(
  '/store-applications',
  authenticate,
  validate({ body: applicationBody }),
  controller.createApplication,
);
router.get(
  '/store-applications/my',
  authenticate,
  controller.myApplications,
);
router.put(
  '/store-applications/:id',
  authenticate,
  validate({ params: idParams, body: applicationBody }),
  controller.updateApplication,
);

router.get(
  '/admin/stores',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate({ query: adminListQuery }),
  controller.adminList,
);
router.get(
  '/admin/stores/:id',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate({ params: idParams }),
  controller.adminDetail,
);
router.put(
  '/admin/stores/:id/price-mode',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate({ params: idParams, body: priceModeBody }),
  controller.priceMode,
);
router.post(
  '/admin/stores/:id/:action',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate({
    params: z.object({
      id: z.string().trim().min(1).max(128),
      action: z.enum([
        'approve',
        'reject',
        'request-correction',
        'suspend',
        'restrict',
        'reactivate',
        'close',
      ]),
    }),
    body: reasonBody,
  }),
  controller.transition,
);

export default router;
