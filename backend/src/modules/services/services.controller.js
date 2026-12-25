import asyncHandler from '../../utils/asyncHandler.util.js';
import { ok } from '../../utils/response.util.js';
import * as service from '../../services/services.service.js';

export const listPublic = asyncHandler(async (req, res) => {
  const items = await service.listPublicServices(req.query);
  return ok(res, items);
});

export const categories = asyncHandler(async (req, res) => {
  return ok(res, await service.listPublicCategories());
});

export const use = asyncHandler(async (req, res) => {
  await service.incrementUsage(req.params.id);
  return ok(res, { ok: true });
});