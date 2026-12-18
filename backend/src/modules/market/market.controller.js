import asyncHandler from '../../utils/asyncHandler.util.js';
import { ok, AppError } from '../../utils/response.util.js';
import { validate } from '../../middlewares/validation.middleware.js';
import { z } from 'zod';
import * as service from './market.service.js';

const idSchema = z.string().trim().min(1).max(128);
const paginationShape = {
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
};
const productQuerySchema = z.object({
  ...paginationShape,
  q: z.string().trim().max(120).optional(),
  categoryId: idSchema.optional(),
  brand: z.string().trim().max(120).optional(),
  manufacturerId: idSchema.optional(),
  storeId: idSchema.optional(),
  province: z.string().trim().max(120).optional(),
  minPrice: z.coerce.number().min(0).max(1e12).optional(),
  maxPrice: z.coerce.number().min(0).max(1e12).optional(),
  discountMin: z.coerce.number().min(0).max(100).optional(),
  storeName: z.string().trim().max(120).optional(),
  isFeatured: z.enum(['true', 'false']).optional(),
  isPromoted: z.enum(['true', 'false']).optional(),
  inStock: z.enum(['true', 'false']).optional(),
  sort: z.enum(['newest', 'cheapest', 'expensive', 'mostViewed', 'mostSellers', 'discount']).optional(),
  sortBy: z.enum(['newest', 'cheapest', 'expensive', 'mostViewed', 'mostSellers', 'discount']).optional(),
}).strip();
const storesQuerySchema = z.object({
  ...paginationShape,
  q: z.string().trim().max(120).optional(),
  province: z.string().trim().max(120).optional(),
}).strip();
const featuredQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(20).default(10),
}).strip();
const historyQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(365).default(30),
}).strip();
const searchQuerySchema = z.object({
  ...productQuerySchema.shape,
  q: z.string().trim().min(1).max(120),
}).strip();
const idParamsSchema = z.object({ id: idSchema }).strip();

function validated(parts, handler) {
  return (req, res, next) =>
    validate(parts)(req, res, (err) => (err ? next(err) : handler(req, res, next)));
}

function paginationMeta(result) {
  const { page, limit, total } = result;
  return { page, limit, total, hasMore: page * limit < total };
}

const categoriesHandler = asyncHandler(async (_req, res) => {
  return ok(res, await service.listCategories());
});

const featuredHandler = asyncHandler(async (req, res) => {
  return ok(res, await service.getFeatured(req.query.limit));
});

const optionalNumber = (value) => (value === undefined ? undefined : Number(value));

function toProductParams(query) {
  return {
    ...query,
    inStock: query.inStock === 'true',
    minPrice: optionalNumber(query.minPrice),
    maxPrice: optionalNumber(query.maxPrice),
    discountMin: optionalNumber(query.discountMin),
    isFeatured: query.isFeatured === 'true' ? true : (query.isFeatured === 'false' ? false : undefined),
    isPromoted: query.isPromoted === 'true' ? true : (query.isPromoted === 'false' ? false : undefined),
    sort: query.sort ?? query.sortBy,
  };
}

const productsHandler = asyncHandler(async (req, res) => {
  const result = await service.listProducts(toProductParams(req.query));
  return ok(res, result.items, undefined, paginationMeta(result));
});

const productHandler = asyncHandler(async (req, res) => {
  return ok(res, await service.getProduct(req.params.id));
});

const productListingsHandler = asyncHandler(async (req, res) => {
  return ok(res, await service.getProductListings(req.params.id));
});

const priceHistoryHandler = asyncHandler(async (req, res) => {
  return ok(res, await service.getPriceHistory(req.params.id, req.query.days));
});

const storesHandler = asyncHandler(async (req, res) => {
  const result = await service.listStores(req.query);
  return ok(res, result.items, undefined, paginationMeta(result));
});

const storeHandler = asyncHandler(async (req, res) => {
  return ok(res, await service.getStore(req.params.id));
});

const searchHandler = asyncHandler(async (req, res) => {
  const result = await service.listProducts(toProductParams(req.query));
  return ok(res, result.items, undefined, paginationMeta(result));
});

export const getCategories = validated({ query: z.object({}).strip() }, categoriesHandler);
export const getFeatured = validated({ query: featuredQuerySchema }, featuredHandler);
export const listProducts = validated({ query: productQuerySchema }, productsHandler);
export const getProduct = validated({ params: idParamsSchema }, productHandler);
export const getProductListings = validated({ params: idParamsSchema }, productListingsHandler);
export const getPriceHistory = validated(
  { query: historyQuerySchema, params: idParamsSchema },
  priceHistoryHandler,
);
export const listStores = validated({ query: storesQuerySchema }, storesHandler);
export const getStore = validated({ params: idParamsSchema }, storeHandler);
export const search = validated({ query: searchQuerySchema }, searchHandler);

// Names consumed by the existing market.routes.js.
export const categories = getCategories;
export const featuredProducts = getFeatured;
export const products = listProducts;
export const productDetail = getProduct;
export const productListings = getProductListings;
export const productPriceHistory = getPriceHistory;
export const stores = listStores;
export const storeDetail = getStore;

export const storeBySlug = asyncHandler(async (req, res) => {
  return ok(res, await service.getStoreBySlug(req.params.slug));
});