import { Router } from 'express';
import { PROVINCES } from '../config/provinces.js';
import { JOB_ROLES } from '../config/job-roles.js';
import { ok } from '../utils/response.util.js';

const router = Router();

router.get('/targeting-options', (req, res) => {
  return ok(res, { provinces: PROVINCES, jobRoles: JOB_ROLES });
});

export default router;
