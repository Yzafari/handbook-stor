import asyncHandler from '../../utils/asyncHandler.util.js';
import { ok, created } from '../../utils/response.util.js';
import * as service from './market.seller-products.service.js';

export const listSellerProducts = asyncHandler(async (req, res) => {
  const result = await service.listSellerProducts(req.user.id, req.query);
  return ok(res, result.items, undefined, {
    page: result.page,
    limit: result.limit,
    total: result.total,
    hasMore: result.hasMore,
  });
});

export const getSellerProduct = asyncHandler(async (req, res) => {
  return ok(res, await service.getSellerProduct(req.user.id, req.params.id));
});

export const createSellerProduct = asyncHandler(async (req, res) => {
  return created(res, await service.createSellerProduct(req.user.id, req.body), 'محصول با موفقیت ایجاد شد');
});

export const updateSellerProduct = asyncHandler(async (req, res) => {
  return ok(res, await service.updateSellerProduct(req.user.id, req.params.id, req.body), 'محصول با موفقیت به‌روزرسانی شد');
});

export const deleteSellerProduct = asyncHandler(async (req, res) => {
  return ok(res, await service.deleteSellerProduct(req.user.id, req.params.id), 'محصول حذف شد');
});
