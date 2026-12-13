import { ok, AppError } from '../utils/response.util.js';
import { findStandardByKey, listStandards } from '../services/standards.service.js';

/** GET /api/v1/standards */
export async function listStandardsHandler(req, res, next) {
  try {
    return ok(res, await listStandards());
  } catch (error) {
    return next(error);
  }
}

/** GET /api/v1/standards/:key */
export async function getStandardHandler(req, res, next) {
  try {
    const item = await findStandardByKey(req.params.key);
    if (!item) throw new AppError(404, 'STANDARD_NOT_FOUND', 'استاندارد مورد نظر پیدا نشد');
    return ok(res, item);
  } catch (error) {
    return next(error);
  }
}