import { z } from 'zod';

export const SELLER_PRODUCT_AVAILABILITIES = ['IN_STOCK', 'OUT_OF_STOCK', 'ON_REQUEST'];
export const SELLER_PRODUCT_STATUSES = [
  'DRAFT',
  'PENDING_REVIEW',
  'ACTIVE',
  'INACTIVE',
  'SUSPENDED',
  'UNAVAILABLE',
  'HIDDEN',
];

const idSchema = z.string().trim().min(1).max(128);

const imagesSchema = z.array(z.string().trim().min(1).max(1000)).max(10);

const productFields = {
  name: z.string().trim().min(2, 'نام محصول باید حداقل ۲ نویسه باشد').max(200),
  price: z.coerce
    .number({ error: 'قیمت الزامی است' })
    .min(0, 'قیمت نمی‌تواند منفی باشد')
    .max(1e12),
  categoryId: idSchema,
  availability: z.enum(SELLER_PRODUCT_AVAILABILITIES),
  description: z.string().trim().max(2000).optional(),
  images: imagesSchema.optional(),
  inventoryQuantity: z.coerce.number().int().min(0).max(1e9).optional(),
  minOrderQuantity: z.coerce.number().int().min(1).max(1e9).optional(),
  brand: z.string().trim().max(120).optional(),
  currency: z.enum(['IRR', 'IRT']).optional(),
};

export const createSellerProductSchema = z.object(productFields).strict();

export const updateSellerProductSchema = z
  .object(productFields)
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'حداقل یک فیلد برای به‌روزرسانی لازم است',
  });

export const sellerProductParamsSchema = z.object({ id: idSchema });

export const sellerProductsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    includeDeleted: z.enum(['true', 'false']).optional(),
    q: z.string().trim().max(120).optional(),
    status: z.enum(SELLER_PRODUCT_STATUSES).optional(),
  })
  .strip();
