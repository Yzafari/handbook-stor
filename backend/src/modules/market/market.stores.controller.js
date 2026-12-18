import asyncHandler from '../../utils/asyncHandler.util.js';
import { ok, created } from '../../utils/response.util.js';
import * as service from './market.stores.service.js';

export const createApplication = asyncHandler(async (req, res) => {
  const data = await service.createStoreApplication(req.user, req.body);
  return created(res, data, 'درخواست شما ثبت شد و منتظر بررسی پشتیبانی است');
});

export const myApplications = asyncHandler(async (req, res) => {
  return ok(res, await service.listMyApplications(req.user));
});

export const updateApplication = asyncHandler(async (req, res) => {
  return ok(
    res,
    await service.updateMyApplication(req.user, req.params.id, req.body),
  );
});

export const adminList = asyncHandler(async (req, res) => {
  const result = await service.listStoresAdmin(req.query);
  return ok(res, result.items, undefined, {
    page: result.page,
    limit: result.limit,
    total: result.total,
    hasMore: result.page * result.limit < result.total,
  });
});

export const adminDetail = asyncHandler(async (req, res) => {
  return ok(res, await service.getStoreAdmin(req.params.id, req.user));
});

export const transition = asyncHandler(async (req, res) => {
  return ok(
    res,
    await service.transitionStore(
      req.user,
      req.params.id,
      req.params.action,
      req.body.reason,
    ),
  );
});

export const priceMode = asyncHandler(async (req, res) => {
  return ok(
    res,
    await service.setPriceUpdateMode(
      req.user,
      req.params.id,
      req.body.mode,
      req.body.reason,
    ),
  );
});

export const commissionRate = asyncHandler(async (req, res) => {
  return ok(
    res,
    await service.setCommissionRate(
      req.user,
      req.params.id,
      req.body.rate,
      req.body.reason,
    ),
  );
});