import { Router } from 'express';
import { authenticate } from '../middlewares/auth.middleware.js';
import { authLimiter } from '../middlewares/rateLimit.middleware.js';
import * as controller from '../controllers/ticket.controller.js';

const router = Router();
router.post('/', authLimiter, controller.createTicketHandler);
router.get('/my', authLimiter, authenticate, controller.myTicketsHandler);
router.get('/:tracking_code', authLimiter, controller.getTicketByTrackingCodeHandler);
router.post('/:id/messages', authLimiter, controller.addMessageHandler);

export default router;
