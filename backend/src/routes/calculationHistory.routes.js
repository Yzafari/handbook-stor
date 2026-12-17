import express from 'express';
import {
  create,
  getAll,
  syncHistory,
} from '../controllers/calculationHistory.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { requireFeature } from '../middlewares/feature-access.middleware.js';
import { FEATURES } from '../config/plan-features.js';

const router = express.Router();
const guard = [authenticate, requireFeature(FEATURES.TECHNICAL_TOOLS)];

router.post('/sync', ...guard, syncHistory);
router.post('/', ...guard, create);
router.get('/', ...guard, getAll);

export default router;
