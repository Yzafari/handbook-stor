import fs from 'fs';
import { Router } from 'express';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { authorizeRoles } from '../../middlewares/role.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import { z } from 'zod';
import * as controller from './market.stores.controller.js';
import { AppError, created } from '../../utils/response.util.js';

const router = Router();

const STORE_DOC_DIR = 'uploads/store-docs/';
const STORE_DOC_EXTENSIONS = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'application/pdf': '.pdf',
};

fs.mkdirSync('uploads/store-docs', { recursive: true });

const storeDocumentUpload = multer({
  storage: multer.diskStorage({
    destination: STORE_DOC_DIR,
    filename(req, file, callback) {
      callback(null, `${randomUUID()}${STORE_DOC_EXTENSIONS[file.mimetype]}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter(req, file, callback) {
    if (!Object.hasOwn(STORE_DOC_EXTENSIONS, file.mimetype)) {
      return callback(new AppError(415, 'UNSUPPORTED_FILE_TYPE', 'نوع فایل مجاز نیست'));
    }
    callback(null, true);
  },
});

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
    url: z.string().trim().max(500).refine((value) => {
      if (/^uploads\/store-docs\/[0-9a-f-]{36}\.(jpg|png|pdf)$/.test(value)) return true;
      try {
        return new URL(value).protocol === 'https:';
      } catch {
        return false;
      }
    }),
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
router.post(
  '/store-applications/upload-document',
  authenticate,
  (req, res, next) => {
    storeDocumentUpload.single('document')(req, res, (error) => {
      if (!error) return next();
      if (error instanceof multer.MulterError) {
        return next(new AppError(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400, 'UPLOAD_ERROR', 'بارگذاری فایل ناموفق بود'));
      }
      return next(error);
    });
  },
  (req, res, next) => {
    if (!req.file) return next(new AppError(400, 'FILE_REQUIRED', 'فایلی بارگذاری نشده است'));
    return created(res, { path: `${STORE_DOC_DIR}${req.file.filename}` }, 'فایل بارگذاری شد');
  },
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
