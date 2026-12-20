import { Router } from 'express';
import asyncHandler from '../../utils/asyncHandler.util.js';
import { ok, created } from '../../utils/response.util.js';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { authorizeRoles } from '../../middlewares/role.middleware.js';
import {
  listAuctions,
  listJobs,
  createJobAd,
  listMyJobAds,
  listJobAds,
  moderateJobAd,
} from './market.opportunities.service.js';

const router = Router();
const adminOnly = [authenticate, authorizeRoles('ADMIN', 'SUPER_ADMIN')];

router.get(
  '/auctions',
  asyncHandler(async (req, res) => {
    const data = await listAuctions();
    return ok(res, data);
  })
);

router.get(
  '/jobs',
  asyncHandler(async (req, res) => {
    const data = await listJobs();
    return ok(res, data);
  })
);

// Submit a job-seeker or credential-rental ad. It stays PENDING until an
// admin or super admin approves it.
router.post(
  '/job-ads',
  asyncHandler(async (req, res) => {
    const data = await createJobAd(req.body, req.user?.id ?? null);
    return created(res, data, 'آگهی ثبت شد و پس از تأیید مدیر نمایش داده می‌شود');
  })
);

// Signed-in user's submitted ads with status (no phone).
router.get(
  '/job-ads/mine',
  authenticate,
  asyncHandler(async (req, res) => {
    const data = await listMyJobAds(req.user?.id);
    return ok(res, data);
  })
);

// Admin review (contact phone is visible here only).
router.get(
  '/admin/job-ads',
  ...adminOnly,
  asyncHandler(async (req, res) => {
    const data = await listJobAds(req.query);
    return ok(res, data);
  })
);

router.patch(
  '/admin/job-ads/:id/approve',
  ...adminOnly,
  asyncHandler(async (req, res) => {
    const data = await moderateJobAd({
      id: req.params.id,
      status: 'APPROVED',
      reviewedById: req.user?.id,
      reviewNote: req.body?.reviewNote,
    });
    return ok(res, data, 'آگهی تأیید شد');
  })
);

router.patch(
  '/admin/job-ads/:id/reject',
  ...adminOnly,
  asyncHandler(async (req, res) => {
    const data = await moderateJobAd({
      id: req.params.id,
      status: 'REJECTED',
      reviewedById: req.user?.id,
      reviewNote: req.body?.reviewNote,
    });
    return ok(res, data, 'آگهی رد شد');
  })
);

export default router;
