import fs from 'fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { randomUUID } from 'node:crypto';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { authorizeRoles } from '../../middlewares/role.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import { z } from 'zod';
import asyncHandler from '../../utils/asyncHandler.util.js';
import * as controller from './market.stores.controller.js';
import * as storeFiles from './market.store-files.service.js';
import { buildMultiStoreExport } from './market.excel.export.js';
import { ok, AppError, created } from '../../utils/response.util.js';
import { UPLOADS_DIR } from '../../config/paths.js';

const router = Router();

const STORE_DOC_ABS_DIR = path.join(UPLOADS_DIR, 'store-docs');
const STORE_DOC_URL_PREFIX = 'uploads/store-docs/';
const STORE_DOC_EXTENSIONS = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'application/pdf': '.pdf',
};

fs.mkdirSync(STORE_DOC_ABS_DIR, { recursive: true, mode: 0o700 });

const FILE_SIGNATURES = {
  'image/jpeg': [[0xff, 0xd8, 0xff]],
  'image/png': [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  'application/pdf': [[0x25, 0x50, 0x44, 0x46, 0x2d]],
};

const storeDocumentLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? req.ip,
});

const storeDocUploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? 'anonymous',
});

async function hasMagicBytes(filePath, mimetype) {
  const signatures = FILE_SIGNATURES[mimetype] ?? [];
  const handle = await fs.promises.open(filePath, 'r');
  try {
    const header = Buffer.alloc(8);
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    return signatures.some((signature) =>
      bytesRead >= signature.length && signature.every((byte, i) => header[i] === byte),
    );
  } finally {
    await handle.close();
  }
}

async function verifyStoreDocument(req, res, next) {
  if (!req.file) return next(new AppError(400, 'FILE_REQUIRED', 'فایلی بارگذاری نشده است'));
  try {
    if (!(await hasMagicBytes(req.file.path, req.file.mimetype))) {
      await fs.promises.unlink(req.file.path).catch(() => {});
      return next(new AppError(415, 'UNSUPPORTED_FILE_TYPE', 'محتوای فایل با نوع آن مطابقت ندارد'));
    }
    return next();
  } catch (error) {
    return next(error);
  }
}

const storeDocumentUpload = multer({
  storage: multer.diskStorage({
    destination: STORE_DOC_ABS_DIR,
    filename(req, file, callback) {
      callback(null, `${req.user.id}-${randomUUID()}${STORE_DOC_EXTENSIONS[file.mimetype]}`);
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

const excelUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter(req, file, callback) {
    if (!file.originalname.toLowerCase().endsWith('.xlsx')) {
      return callback(new AppError(415, 'UNSUPPORTED_FILE_TYPE', 'فقط فایل با پسوند xlsx مجاز است'));
    }
    callback(null, true);
  },
});

function uploadExcel(req, res, next) {
  excelUpload.single('file')(req, res, (error) => {
    if (!error) return next();
    if (error instanceof AppError) return next(error);
    if (error instanceof multer.MulterError) {
      return next(new AppError(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400, 'UPLOAD_ERROR', 'بارگذاری فایل ناموفق بود'));
    }
    return next(error);
  });
}

function sendStoreFile(res, { fileName, buffer }) {
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="store-file.xlsx"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
  );
  return res.send(buffer);
}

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
      if (/^uploads\/store-docs\/[A-Za-z0-9_-]+-[0-9a-f-]{36}\.(jpg|png|pdf)$/.test(value)) return true;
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

const commissionRateBody = z.object({
  rate: z.number().min(0).max(100),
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
  storeDocUploadLimiter,
  storeDocumentLimiter,
  (req, res, next) => {
    storeDocumentUpload.single('document')(req, res, (error) => {
      if (!error) return next();
      if (error instanceof multer.MulterError) {
        return next(new AppError(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400, 'UPLOAD_ERROR', 'بارگذاری فایل ناموفق بود'));
      }
      return next(error);
    });
  },
  verifyStoreDocument,
  (req, res) => created(res, { path: `${STORE_DOC_URL_PREFIX}${req.file.filename}` }, 'فایل بارگذاری شد'),
);

router.get(
  '/store/file',
  authenticate,
  asyncHandler(async (req, res) => {
    const store = await storeFiles.getSellerStore(req.user.id);
    const file = await storeFiles.getStoreFileBuffer(store);
    return sendStoreFile(res, file);
  }),
);
router.post(
  '/store/file',
  authenticate,
  uploadExcel,
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError(400, 'FILE_REQUIRED', 'فایلی بارگذاری نشده است');
    }
    const store = await storeFiles.getSellerStore(req.user.id);
    const job = await storeFiles.importStoreFile({
      store,
      buffer: req.file.buffer,
      fileName: req.file.originalname,
      actor: req.user,
      source: 'SELLER_UPLOAD',
    });
    return ok(res, job, 'فایل فروشگاه بررسی شد');
  }),
);
router.get(
  '/store/import-history',
  authenticate,
  asyncHandler(async (req, res) => {
    const store = await storeFiles.getSellerStore(req.user.id);
    const result = await storeFiles.listStoreImportJobs(store.id, req.query);
    return ok(res, result.items, undefined, {
      page: result.page,
      limit: result.limit,
      total: result.total,
    });
  }),
);
router.get(
  '/store/import-history/:id',
  authenticate,
  validate({ params: idParams }),
  asyncHandler(async (req, res) => {
    const store = await storeFiles.getSellerStore(req.user.id);
    const job = await storeFiles.getStoreImportJob(store.id, req.params.id);
    return ok(res, job);
  }),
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
  '/admin/stores/export',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  asyncHandler(async (_req, res) => {
    const buffer = await buildMultiStoreExport();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="market-export.xlsx"');
    return res.send(buffer);
  }),
);

router.get(
  '/admin/export',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  asyncHandler(async (_req, res) => {
    const buffer = await buildMultiStoreExport();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="market-export.xlsx"');
    return res.send(buffer);
  }),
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
router.get(
  '/admin/stores/:id/file',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate({ params: idParams }),
  asyncHandler(async (req, res) => {
    const store = await storeFiles.getAdminStore(req.params.id);
    const file = await storeFiles.getStoreFileBuffer(store);
    return sendStoreFile(res, file);
  }),
);
router.post(
  '/admin/stores/:id/file',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate({ params: idParams }),
  uploadExcel,
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError(400, 'FILE_REQUIRED', 'فایلی بارگذاری نشده است');
    }
    const store = await storeFiles.getAdminStore(req.params.id);
    const job = await storeFiles.importStoreFile({
      store,
      buffer: req.file.buffer,
      fileName: req.file.originalname,
      actor: req.user,
      source: 'ADMIN_UPLOAD',
    });
    return ok(res, job, 'فایل فروشگاه بررسی شد');
  }),
);
router.get(
  '/admin/import-history',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  asyncHandler(async (req, res) => {
    const result = await storeFiles.listAllImportJobs(req.query);
    return ok(res, result.items, undefined, {
      page: result.page,
      limit: result.limit,
      total: result.total,
    });
  }),
);
router.get(
  '/admin/import-history/:id',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate({ params: idParams }),
  asyncHandler(async (req, res) => {
    const job = await storeFiles.getStoreImportJob(null, req.params.id);
    return ok(res, job);
  }),
);
router.put(
  '/admin/stores/:id/price-mode',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate({ params: idParams, body: priceModeBody }),
  controller.priceMode,
);
router.put(
  '/admin/stores/:id/commission-rate',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate({ params: idParams, body: commissionRateBody }),
  controller.commissionRate,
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

const storeDocumentParams = z.object({
  name: z.string().regex(/^[A-Za-z0-9_-]+-[0-9a-f-]{36}\.(jpg|png|pdf)$/),
});

router.get(
  '/admin/store-docs/:name',
  authenticate,
  authorizeRoles('ADMIN', 'SUPER_ADMIN'),
  validate({ params: storeDocumentParams }),
  (req, res, next) => {
    const safeName = path.basename(req.params.name);
    const baseDir = path.resolve(STORE_DOC_ABS_DIR);
    const filePath = path.resolve(baseDir, safeName);

    if (path.dirname(filePath) !== baseDir) {
      return next(new AppError(400, 'INVALID_FILE_NAME', 'نام فایل نامعتبر است'));
    }

    res.download(filePath, safeName, (error) => {
      if (error && !res.headersSent) {
        next(new AppError(404, 'STORE_DOCUMENT_NOT_FOUND', 'فایل یافت نشد'));
      }
    });
  },
);

export default router;
