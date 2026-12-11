import express from 'express';
import {
  listSafetyMessagesHandler,
  approveSafetyMessageHandler,
  rejectSafetyMessageHandler,
} from '../controllers/safety.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { authorizeRoles } from '../middlewares/role.middleware.js';

const adminOnly = [authenticate, authorizeRoles('ADMIN', 'SUPER_ADMIN')];

const router = express.Router();

router.get('/', ...adminOnly, listSafetyMessagesHandler);
router.patch('/:id/approve', ...adminOnly, approveSafetyMessageHandler);
router.patch('/:id/reject', ...adminOnly, rejectSafetyMessageHandler);

export default router;
