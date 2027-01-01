import { Router } from 'express';
import { ok } from '../../utils/response.util.js';
import authRoutes from './auth.routes.js';
import userRoutes from '../user.routes.js';
import planRoutes from '../plan.routes.js';
import subscriptionRoutes from '../subscription.routes.js';
import paymentRoutes from '../payment.routes.js';
import calculationHistoryRoutes from '../calculationHistory.routes.js';
import deviceRoutes from '../devices.routes.js';
import ticketsRoutes from '../tickets.routes.js';
import safetyRoutes from '../safety.routes.js';
import standardsRoutes from '../standards.routes.js';
import metaRoutes from '../meta.routes.js';
import { discoverAndRegisterModules, mountRegisteredModules } from '../../core/module-registry.js';
import { requireActiveSubscription } from '../../middlewares/subscription-gate.middleware.js';

const router = Router();
router.get('/health', (req, res) => ok(res, { status: 'up', apiVersion: 'v1' }));
// Subscription gate covers every v1 route, including mounted modules.
router.use(requireActiveSubscription);
router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/plans', planRoutes);
router.use('/subscriptions', subscriptionRoutes);
router.use('/subscription', subscriptionRoutes);
router.use('/payment', paymentRoutes);
router.use('/calculation-history', calculationHistoryRoutes);
router.use('/devices', deviceRoutes);
router.use('/tickets', ticketsRoutes);
router.use('/support/tickets', ticketsRoutes);
router.use('/safety-messages', safetyRoutes);
router.use('/safety', safetyRoutes);
router.use('/standards', standardsRoutes);
router.use('/meta', metaRoutes);

// Modules opt in through an enabled manifest and are mounted at their own basePath.
await discoverAndRegisterModules();
mountRegisteredModules(router);

export default router;
