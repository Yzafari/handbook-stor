import { Router } from 'express';
import { ok } from '../utils/response.util.js';
import authRoutes from './auth.routes.js';
import userRoutes from './user.routes.js';
import planRoutes from './plan.routes.js';
import subscriptionRoutes from './subscription.routes.js';
import paymentRoutes from './payment.routes.js';
import adminRoutes from './admin.routes.js';
import calculationHistoryRoutes from './calculationHistory.routes.js';
import deviceRoutes from './devices.routes.js';
import ticketsRoutes from './tickets.routes.js';
import notificationCampaignRoutes from './notification-campaign.routes.js';
import metaRoutes from './meta.routes.js';
import { requireActiveSubscription } from '../middlewares/subscription-gate.middleware.js';

const router = Router();

router.get('/health', (req, res) => ok(res, { status: 'up' }));

// Subscription gate runs once for every route below. Allowed paths (auth,
// subscription status, plans/payment, market, profile, admin) pass through.
router.use(requireActiveSubscription);

// Stricter per-IP limiters are applied here so route pieces cannot forget them.
router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/plans', planRoutes);
router.use('/subscriptions', subscriptionRoutes);
router.use('/subscription', subscriptionRoutes);
router.use('/payment', paymentRoutes);
router.use('/admin', adminRoutes);
router.use('/calculation-history', calculationHistoryRoutes);
router.use('/devices', deviceRoutes);
router.use('/tickets', ticketsRoutes);
router.use('/support/tickets', ticketsRoutes);
router.use('/notification-campaigns', notificationCampaignRoutes);
router.use('/meta', metaRoutes);

export default router;
