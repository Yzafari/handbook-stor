import { Router } from 'express';
import fs from 'fs';
import path from 'node:path';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import asyncHandler from '../../utils/asyncHandler.util.js';
import { sellerProductWriteLimiter } from '../../middlewares/rateLimit.middleware.js';
import * as controller from './market.seller-products.controller.js';
import multer from 'multer';
import { uploadProductImage } from '../../middlewares/upload.middleware.js';
import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';
import {
  createSellerProductSchema,
  updateSellerProductSchema,
  sellerProductParamsSchema,
  sellerProductsQuerySchema,
} from './market.seller-products.validators.js';

const router = Router();

router.get(
  '/seller/products',
  authenticate,
  validate({ query: sellerProductsQuerySchema }),
  controller.listSellerProducts,
);

router.post(
  '/seller/products',
  authenticate,
  sellerProductWriteLimiter,
  validate({ body: createSellerProductSchema }),
  controller.createSellerProduct,
);

router.get(
  '/seller/products/:id',
  authenticate,
  validate({ params: sellerProductParamsSchema }),
  controller.getSellerProduct,
);

router.put(
  '/seller/products/:id',
  authenticate,
  sellerProductWriteLimiter,
  validate({ params: sellerProductParamsSchema, body: updateSellerProductSchema }),
  controller.updateSellerProduct,
);

router.delete(
  '/seller/products/:id',
  authenticate,
  sellerProductWriteLimiter,
  validate({ params: sellerProductParamsSchema }),
  controller.deleteSellerProduct,
);

async function getSellerStoreForUser(userId) {
  const store = await prisma.marketStore.findFirst({
    where: {
      status: 'APPROVED',
      OR: [{ ownerUserId: userId }, { members: { some: { userId } } }],
    },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });
  if (!store) {
    throw new AppError(403, 'NOT_A_SELLER', 'برای حساب شما فروشگاه تأییدشده‌ای ثبت نشده است');
  }
  return store;
}

function runUpload(req, res) {
  return new Promise((resolve, reject) => {
    uploadProductImage(req, res, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

router.post(
  '/seller/products/:id/image',
  authenticate,
  validate({ params: sellerProductParamsSchema }),
  asyncHandler(async (req, res) => {
    const product = await prisma.marketProduct.findUnique({
      where: { id: req.params.id },
      select: { id: true, ownerStoreId: true },
    });
    if (!product) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'محصول یافت نشد');
    }
    const store = await getSellerStoreForUser(req.user.id);
    if (product.ownerStoreId !== store.id) {
      throw new AppError(403, 'FORBIDDEN', 'این محصول متعلق به فروشگاه دیگری است');
    }

    try {
      await runUpload(req, res);
    } catch (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          throw new AppError(413, 'PAYLOAD_TOO_LARGE', 'File exceeds 2MB limit');
        }
        throw new AppError(400, 'UPLOAD_ERROR', 'Upload failed');
      }
      if (err && err.message === 'INVALID_FILE_TYPE') {
        throw new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Only jpg, png, webp allowed');
      }
      throw err;
    }

    if (!req.file) {
      throw new AppError(400, 'FILE_REQUIRED', 'فایلی بارگذاری نشده است');
    }

    const imageUrl = `/uploads/products/${req.file.filename}`;
    await prisma.marketProduct.update({
      where: { id: req.params.id },
      data: { imageUrl },
    });

    return res.status(200).json({ imageUrl });
  }),
);

router.delete(
  '/seller/products/:id/image',
  authenticate,
  validate({ params: sellerProductParamsSchema }),
  asyncHandler(async (req, res) => {
    const product = await prisma.marketProduct.findUnique({
      where: { id: req.params.id },
      select: { id: true, ownerStoreId: true, imageUrl: true },
    });
    if (!product) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'محصول یافت نشد');
    }
    const store = await getSellerStoreForUser(req.user.id);
    if (product.ownerStoreId !== store.id) {
      throw new AppError(403, 'FORBIDDEN', 'این محصول متعلق به فروشگاه دیگری است');
    }

    if (product.imageUrl) {
      // product.imageUrl is /uploads/products/...; storage root is storage/
      const full = path.join(process.cwd(), 'storage', product.imageUrl.replace(/^\//, ''));
      fs.unlink(full, (err) => {
        if (err && err.code !== 'ENOENT') console.warn(err);
      });
    }

    await prisma.marketProduct.update({
      where: { id: req.params.id },
      data: { imageUrl: null },
    });

    return res.status(200).json({ imageUrl: null });
  }),
);

export default router;
