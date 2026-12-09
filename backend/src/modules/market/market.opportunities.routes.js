import { Router } from 'express';
import asyncHandler from '../../utils/asyncHandler.util.js';
import { ok } from '../../utils/response.util.js';
import { listAuctions, listJobs } from './market.opportunities.service.js';

const router = Router();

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

export default router;
