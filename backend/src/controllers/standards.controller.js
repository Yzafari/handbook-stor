import { ok, AppError } from '../utils/response.util.js';
import { findStandardById, listStandards } from '../services/standards.service.js';

/** GET /api/v1/standards */
export function listStandardsHandler(req, res) {
  return ok(res, listStandards());
}

/** GET /api/v1/standards/:id */
export function getStandardHandler(req, res, next) {
  const item = findStandardById(req.params.id);
  if (!item) {
    return next(new AppError(404, 'STANDARD_NOT_FOUND', 'استاندارد مورد نظر پیدا نشد'));
  }
  return ok(res, item);
}
