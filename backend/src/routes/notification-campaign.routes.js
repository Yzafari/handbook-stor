import { Router } from 'express';
import {
  createCampaign,
  updateCampaign,
  scheduleCampaign,
  sendNowCampaign,
  cancelCampaign,
  listCampaigns,
  getCampaignDetail,
  listDeliveries,
  getCampaignReport,
} from '../services/notification-campaign.service.js';
import { validate } from '../middlewares/validation.middleware.js';
import { createNotificationCampaignSchema, updateNotificationCampaignSchema, scheduleNotificationCampaignSchema, listNotificationCampaignsQuerySchema } from '../validators/notification-campaign.validator.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { authorizeRoles } from '../middlewares/role.middleware.js';
import { ROLES } from '../config/constants.js';

const router = Router();

// All routes require authentication
router.use(authenticate);

// Admin routes - ADMIN and SUPER_ADMIN
router.use(authorizeRoles(ROLES.ADMIN, ROLES.SUPER_ADMIN));

// Create a new notification campaign (SUPER_ADMIN only for some fields, but ADMIN can create drafts)
router.post(
  '/',
  authorizeRoles(ROLES.SUPER_ADMIN),
  validate({ body: createNotificationCampaignSchema }),
  createCampaign,
);

// Update a campaign - only drafts
router.patch(
  '/:id',
  validate({ params: { id: require('zod').string() }, body: updateNotificationCampaignSchema }),
  updateCampaign,
);

// Schedule a campaign
router.post(
  '/:id/schedule',
  validate({ params: { id: require('zod').string() }, body: scheduleNotificationCampaignSchema }),
  scheduleCampaign,
);

// Send a campaign now
router.post(
  '/:id/send-now',
  sendNowCampaign,
);

// Cancel a campaign
router.post(
  '/:id/cancel',
  cancelCampaign,
);

// List campaigns (admin can see all, regular admin sees own)
router.get(
  '/',
  listCampaigns,
);

// Get campaign detail
router.get(
  '/:id',
  validate({ params: { id: require('zod').string() } }),
  getCampaignDetail,
);

// List deliveries for a campaign
router.get(
  '/:id/deliveries',
  validate({ params: { id: require('zod').string() } }),
  listDeliveries,
);

// Get campaign report
router.get(
  '/:id/report',
  validate({ params: { id: require('zod').string() } }),
  getCampaignReport,
);

export default router;
