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
  updateJobAd,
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
    const data = await listJobs(req.query);
    return ok(res, data);
  })
);

// Alias for public approved job ads (filtered by type).
router.get(
  '/job-ads/public',
  asyncHandler(async (req, res) => {
    const data = await listJobs(req.query);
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

// Signed-in user's submitted ads with status (phone visible to owner).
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

// Admin edit all fields.
router.put(
  '/admin/job-ads/:id',
  ...adminOnly,
  asyncHandler(async (req, res) => {
    const data = await updateJobAd(req.params.id, req.body, req.user?.id);
    return ok(res, data, 'آگهی ویرایش شد');
  })
);
router.patch(
  '/admin/job-ads/:id',
  ...adminOnly,
  asyncHandler(async (req, res) => {
    const data = await updateJobAd(req.params.id, req.body, req.user?.id);
    return ok(res, data, 'آگهی ویرایش شد');
  })
);

const approveHandler = async (req, res) => {
  const data = await moderateJobAd({
    id: req.params.id,
    status: 'APPROVED',
    reviewedById: req.user?.id,
    reviewNote: req.body?.reviewNote,
  });
  return ok(res, data, 'آگهی تأیید شد');
};
const rejectHandler = async (req, res) => {
  const data = await moderateJobAd({
    id: req.params.id,
    status: 'REJECTED',
    reviewedById: req.user?.id,
    reviewNote: req.body?.reviewNote,
  });
  return ok(res, data, 'آگهی رد شد');
};

router.patch('/admin/job-ads/:id/approve', ...adminOnly, asyncHandler(approveHandler));
router.post('/admin/job-ads/:id/approve', ...adminOnly, asyncHandler(approveHandler));
router.patch('/admin/job-ads/:id/reject', ...adminOnly, asyncHandler(rejectHandler));
router.post('/admin/job-ads/:id/reject', ...adminOnly, asyncHandler(rejectHandler));

// Alias paths matching spec.
router.post('/admin/ads/:id/approve', ...adminOnly, asyncHandler(approveHandler));
router.post('/admin/ads/:id/reject', ...adminOnly, asyncHandler(rejectHandler));
router.patch('/admin/ads/:id', ...adminOnly, asyncHandler(async (req, res) => {
  const data = await updateJobAd(req.params.id, req.body, req.user?.id);
  return ok(res, data, 'آگهی ویرایش شد');
}));
router.put('/admin/ads/:id', ...adminOnly, asyncHandler(async (req, res) => {
  const data = await updateJobAd(req.params.id, req.body, req.user?.id);
  return ok(res, data, 'آگهی ویرایش شد');
}));
router.get('/admin/ads', ...adminOnly, asyncHandler(async (req, res) => {
  const data = await listJobAds(req.query);
  return ok(res, data);
}));

export default router;