import { AppError } from '../utils/response.util.js';
import { hasFeature } from '../services/feature-access.service.js';

/** Server-side feature guard. Admins pass; plan-restricted users are checked. */
export function requireFeature(feature) {
  return async (req, res, next) => {
    try {
      if (!req.user) return next(new AppError(401, 'UNAUTHORIZED', 'برای دسترسی وارد حساب کاربری خود شوید.'));
      const allowed = await hasFeature(req.user, feature);
      if (!allowed) {
        return next(new AppError(403, 'FEATURE_NOT_IN_PLAN', 'این قابلیت در پلن فعلی شما فعال نیست'));
      }
      return next();
    } catch (error) {
      return next(error);
    }
  };
}
