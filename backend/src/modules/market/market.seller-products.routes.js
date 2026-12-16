import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import { sellerProductWriteLimiter } from '../../middlewares/rateLimit.middleware.js';
import * as controller from './market.seller-products.controller.js';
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

export default router;
