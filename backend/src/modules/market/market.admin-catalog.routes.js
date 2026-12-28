import { Router } from 'express';
import multer from 'multer';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { authorizeRoles } from '../../middlewares/role.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import { z } from 'zod';
import asyncHandler from '../../utils/asyncHandler.util.js';
import { uploadProductImage } from '../../middlewares/upload.middleware.js';
import * as svc from './market.admin-catalog.service.js';
import { ok, created } from '../../utils/response.util.js';

const router = Router();
const idParam = z.object({ id: z.string().trim().min(1).max(128) });

function runUpload(req, res) {
  return new Promise((resolve, reject) => {
    uploadProductImage(req, res, (err) => (err ? reject(err) : resolve()));
  });
}

// Products
router.get('/admin/products/:id', authenticate, authorizeRoles('ADMIN', 'SUPER_ADMIN'), validate({ params: idParam }), asyncHandler(async (req, res) => {
  const product = await svc.getAdminProduct(req.params.id);
  return ok(res, product);
}));

router.post('/admin/products', authenticate, authorizeRoles('SUPER_ADMIN'), asyncHandler(async (req, res) => {
  const product = await svc.createAdminProduct(req.body || {}, req.user);
  return created(res, product, 'کالا ایجاد شد');
}));

router.put('/admin/products/:id', authenticate, authorizeRoles('SUPER_ADMIN'), validate({ params: idParam }), asyncHandler(async (req, res) => {
  const product = await svc.updateAdminProduct(req.params.id, req.body || {}, req.user);
  return ok(res, product, 'کالا به‌روزرسانی شد');
}));

router.delete('/admin/products/:id', authenticate, authorizeRoles('SUPER_ADMIN'), validate({ params: idParam }), asyncHandler(async (req, res) => {
  const result = await svc.deleteAdminProduct(req.params.id, req.user);
  return ok(res, result, 'کالا غیرفعال شد');
}));

router.post('/admin/products/:id/image', authenticate, authorizeRoles('SUPER_ADMIN'), validate({ params: idParam }), asyncHandler(async (req, res) => {
  const product = await svc.getAdminProduct(req.params.id);
  if (!product) throw new Error('not found');
  try {
    await runUpload(req, res);
  } catch (err) {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') throw new (require('../../utils/response.util.js').AppError)(413, 'PAYLOAD_TOO_LARGE', 'حجم فایل بیش از حد مجاز است');
      throw new (require('../../utils/response.util.js').AppError)(400, 'UPLOAD_ERROR', 'بارگذاری فایل ناموفق بود');
    }
    if (err && err.message === 'INVALID_FILE_TYPE') throw new (require('../../utils/response.util.js').AppError)(415, 'UNSUPPORTED_MEDIA_TYPE', 'فقط JPG، PNG و WEBP مجاز است');
    throw err;
  }
  if (!req.file) throw new (require('../../utils/response.util.js').AppError)(400, 'FILE_REQUIRED', 'فایلی ارسال نشده است');
  const imageUrl = `/uploads/products/${req.file.filename}`;
  const updated = await svc.updateAdminProduct(req.params.id, { image: imageUrl }, req.user);
  return ok(res, { imageUrl, image: imageUrl, product: updated }, 'عکس کالا آپلود شد');
}));

router.delete('/admin/products/:id/image', authenticate, authorizeRoles('SUPER_ADMIN'), validate({ params: idParam }), asyncHandler(async (req, res) => {
  const product = await svc.getAdminProduct(req.params.id);
  if (product.imageUrl) {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const full = path.join(process.cwd(), 'storage', product.imageUrl.replace(/^\//, ''));
    fs.unlink(full, (err) => { if (err && err.code !== 'ENOENT') console.warn(err); });
  }
  const updated = await svc.updateAdminProduct(req.params.id, { image: null }, req.user);
  return ok(res, { imageUrl: null, image: null, product: updated }, 'عکس کالا حذف شد');
}));

// Variants
router.post('/admin/products/:id/variants', authenticate, authorizeRoles('SUPER_ADMIN'), validate({ params: idParam }), asyncHandler(async (req, res) => {
  const variant = await svc.createAdminVariant(req.params.id, req.body || {}, req.user);
  return created(res, variant, 'مدل کالا ایجاد شد');
}));

router.put('/admin/variants/:id', authenticate, authorizeRoles('SUPER_ADMIN'), validate({ params: idParam }), asyncHandler(async (req, res) => {
  const variant = await svc.updateAdminVariant(req.params.id, req.body || {}, req.user);
  return ok(res, variant, 'مدل کالا به‌روزرسانی شد');
}));

router.delete('/admin/variants/:id', authenticate, authorizeRoles('SUPER_ADMIN'), validate({ params: idParam }), asyncHandler(async (req, res) => {
  const result = await svc.deleteAdminVariant(req.params.id, req.user);
  return ok(res, result, 'مدل کالا حذف شد');
}));

// Offers
router.post('/admin/variants/:id/offers', authenticate, authorizeRoles('SUPER_ADMIN'), validate({ params: idParam }), asyncHandler(async (req, res) => {
  const offer = await svc.createAdminOffer(req.params.id, req.body || {}, req.user);
  return created(res, offer, 'پیشنهاد ایجاد شد');
}));

router.put('/admin/offers/:id', authenticate, authorizeRoles('SUPER_ADMIN'), validate({ params: idParam }), asyncHandler(async (req, res) => {
  const offer = await svc.updateAdminOffer(req.params.id, req.body || {}, req.user);
  return ok(res, offer, 'پیشنهاد به‌روزرسانی شد');
}));

router.delete('/admin/offers/:id', authenticate, authorizeRoles('SUPER_ADMIN'), validate({ params: idParam }), asyncHandler(async (req, res) => {
  const result = await svc.deleteAdminOffer(req.params.id, req.user);
  return ok(res, result, 'پیشنهاد غیرفعال شد');
}));

// Internal stores (for offer store selection)
router.get('/admin/internal-stores', authenticate, authorizeRoles('ADMIN', 'SUPER_ADMIN'), asyncHandler(async (_req, res) => {
  const stores = await svc.listInternalStores();
  return ok(res, stores);
}));

export default router;
