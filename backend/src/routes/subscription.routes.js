import express from 'express';
import { authenticate } from '../middlewares/auth.middleware.js';
import * as subscriptionController from '../controllers/subscription.controller.js';

const router = express.Router();

router.use(authenticate);

router.get('/me', subscriptionController.mySubscription);
// Regular users cannot change their subscription; only SUPER_ADMIN does that
// from the admin panel.

export default router;
