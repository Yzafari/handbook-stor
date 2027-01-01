import { Router } from 'express';

import { authenticate } from '../middlewares/auth.middleware.js';
import { authorizeRoles } from '../middlewares/role.middleware.js';
import { validate } from '../middlewares/validation.middleware.js';
import { ROLES } from '../config/constants.js';

import {
  listUsersQuery,
  updateUserBody,
  listPaymentsQuery,
  revenueQuery,
  auditQuery,
  supportTicketQuery,
  replyTicketSchema,
  safetyMessageQuery,
  updateSafetyMessageStatusSchema,
  userActivityQuery,
  idParamSchema,
  createPlanSchema,
  updatePlanSchema,
  checkSubscriptionCodeQuery,
  updateSubscriptionCodeBody,
  giftSubscriptionBody,
  listSubscriptionsQuery,
  extendSubscriptionBody,
  updateSubscriptionDatesBody,
  activatePaidSubscriptionBody,
  subscriptionReasonBody,
  serviceCategoryCreateSchema,
  serviceCategoryUpdateSchema,
  userDevicesQuery,
  loginAttemptsQuery,
} from '../validators/admin.validator.js';

import * as adminController from '../controllers/admin.controller.js';

const router = Router();

router.use(authenticate);
router.use(authorizeRoles(ROLES.ADMIN, ROLES.SUPER_ADMIN));

router.post('/push/test', adminController.pushTest);
router.post('/notifications/targeted/preview', adminController.targetedPreview);
router.post('/notifications/targeted/send', adminController.targetedSend);
router.get('/stats', adminController.getStats);
router.get('/dashboard-stats', adminController.getDashboardStats);
router.get(
  '/stats/revenue',
  validate({ query: revenueQuery }),
  adminController.getRevenueSeries,
);

router.get(
  '/users',
  validate({ query: listUsersQuery }),
  adminController.listUsers,
);
router.get(
  '/users/:id',
  validate({ params: idParamSchema }),
  adminController.getUserDetail,
);
router.patch(
  '/users/:id',
  validate({ params: idParamSchema, body: updateUserBody }),
  adminController.updateUser,
);

// ADMIN and SUPER_ADMIN (router-level guard above): reset an account so the
// owner can register again from scratch, and read its session/device history.
router.post(
  '/users/:id/reset',
  validate({ params: idParamSchema }),
  adminController.resetUserAccount,
);
router.get(
  '/users/:id/devices',
  validate({ params: idParamSchema, query: userDevicesQuery }),
  adminController.listUserDevices,
);

// مدیریت وضعیت حسابها فقط برای مدیر ارشد مجاز است
// Issue a one-time password recovery link for accounts without a usable email.
// ADMIN and SUPER_ADMIN (router guard) can call this; the service stops ADMIN
// from resetting a SUPER_ADMIN. The action is written to the audit log.
router.post(
  '/users/:id/password-reset',
  validate({ params: idParamSchema }),
  adminController.issuePasswordReset,
);

router.post(
  '/users/:id/block',
  authorizeRoles(ROLES.SUPER_ADMIN),
  validate({ params: idParamSchema }),
  adminController.blockUser,
);
router.post(
  '/users/:id/unblock',
  authorizeRoles(ROLES.SUPER_ADMIN),
  validate({ params: idParamSchema }),
  adminController.unblockUser,
);
router.post(
  '/users/:id/reset-subscription',
  authorizeRoles(ROLES.SUPER_ADMIN),
  validate({ params: idParamSchema }),
  adminController.resetUserSubscription,
);
router.delete(
  '/users/:id',
  authorizeRoles(ROLES.SUPER_ADMIN),
  validate({ params: idParamSchema }),
  adminController.deleteUser,
);

router.get(
  '/payments',
  validate({ query: listPaymentsQuery }),
  adminController.listPayments,
);
router.get(
  '/payments/:id',
  validate({ params: idParamSchema }),
  adminController.getPaymentDetail,
);

router.get(
  '/audit-logs',
  validate({ query: auditQuery }),
  adminController.listAuditLogs,
);

// Passwordless login requests, rejected requests and failed attempts with the
// identifier / phone number for ADMIN and SUPER_ADMIN.
router.get(
  '/login-attempts',
  validate({ query: loginAttemptsQuery }),
  adminController.listLoginAttempts,
);

router.get(
  '/support-tickets',
  validate({ query: supportTicketQuery }),
  adminController.listSupportTickets,
);
router.get('/support-tickets/unread-count', adminController.unreadSupportTickets);
router.post(
  '/support-tickets/:id/reply',
  validate({ params: idParamSchema, body: replyTicketSchema }),
  adminController.replyToSupportTicket,
);
router.post(
  '/support-tickets/:id/close',
  validate({ params: idParamSchema }),
  adminController.closeSupportTicket,
);

router.get(
  '/safety-messages',
  validate({ query: safetyMessageQuery }),
  adminController.listSafetyMessages,
);
// The router-level authorizeRoles above already admits exactly ADMIN and
// SUPER_ADMIN, so the review action needs no extra guard.
router.patch(
  '/safety-messages/:id/status',
  validate({ params: idParamSchema, body: updateSafetyMessageStatusSchema }),
  adminController.updateSafetyMessageStatus,
);

router.get(
  '/users/:id/activity',
  validate({ params: idParamSchema, query: userActivityQuery }),
  adminController.listUserActivity,
);

// Subscription management: SUPER_ADMIN only.
router.get(
  '/subscriptions/check-code',
  authorizeRoles(ROLES.SUPER_ADMIN),
  validate({ query: checkSubscriptionCodeQuery }),
  adminController.checkSubscriptionCode,
);
router.patch(
  '/subscriptions/:id/code',
  authorizeRoles(ROLES.SUPER_ADMIN),
  validate({ params: idParamSchema, body: updateSubscriptionCodeBody }),
  adminController.updateSubscriptionCode,
);
router.post(
  '/subscriptions/gift',
  authorizeRoles(ROLES.SUPER_ADMIN),
  validate({ body: giftSubscriptionBody }),
  adminController.grantGiftSubscription,
);
router.post(
  '/subscriptions/activate-payment',
  authorizeRoles(ROLES.SUPER_ADMIN),
  validate({ body: activatePaidSubscriptionBody }),
  adminController.activatePaidSubscription,
);
router.get(
  '/subscriptions',
  authorizeRoles(ROLES.SUPER_ADMIN),
  validate({ query: listSubscriptionsQuery }),
  adminController.listSubscriptions,
);
router.get(
  '/subscriptions/:id',
  authorizeRoles(ROLES.SUPER_ADMIN),
  validate({ params: idParamSchema }),
  adminController.getSubscriptionDetail,
);
router.post(
  '/subscriptions/:id/extend',
  authorizeRoles(ROLES.SUPER_ADMIN),
  validate({ params: idParamSchema, body: extendSubscriptionBody }),
  adminController.extendSubscription,
);
router.patch(
  '/subscriptions/:id/dates',
  authorizeRoles(ROLES.SUPER_ADMIN),
  validate({ params: idParamSchema, body: updateSubscriptionDatesBody }),
  adminController.updateSubscriptionDates,
);
router.post(
  '/subscriptions/:id/suspend',
  authorizeRoles(ROLES.SUPER_ADMIN),
  validate({ params: idParamSchema, body: subscriptionReasonBody }),
  adminController.suspendSubscription,
);
router.post(
  '/subscriptions/:id/resume',
  authorizeRoles(ROLES.SUPER_ADMIN),
  validate({ params: idParamSchema, body: subscriptionReasonBody }),
  adminController.resumeSubscription,
);
router.post(
  '/subscriptions/:id/cancel',
  authorizeRoles(ROLES.SUPER_ADMIN),
  validate({ params: idParamSchema, body: subscriptionReasonBody }),
  adminController.cancelSubscription,
);

router.get('/plans', adminController.listAllPlans);

router.post(
  '/plans',
  authorizeRoles(ROLES.SUPER_ADMIN),
  validate({ body: createPlanSchema }),
  adminController.createPlan,
);
router.patch(
  '/plans/:id',
  authorizeRoles(ROLES.SUPER_ADMIN),
  validate({ params: idParamSchema, body: updatePlanSchema }),
  adminController.updatePlan,
);
router.delete(
  '/plans/:id',
  authorizeRoles(ROLES.SUPER_ADMIN),
  validate({ params: idParamSchema }),
  adminController.deletePlan,
);

// Useful-links tabs and links: ADMIN and SUPER_ADMIN can edit both.
const canEditServices = authorizeRoles(ROLES.ADMIN, ROLES.SUPER_ADMIN);
router.get('/services/categories', adminController.listServiceCategories);
router.post('/services/categories', canEditServices, validate({ body: serviceCategoryCreateSchema }), adminController.createServiceCategory);
router.patch('/services/categories/:id', canEditServices, validate({ params: idParamSchema, body: serviceCategoryUpdateSchema }), adminController.updateServiceCategory);
router.delete('/services/categories/:id', canEditServices, validate({ params: idParamSchema }), adminController.deleteServiceCategory);
router.get('/services', adminController.listServiceItems);
router.get('/services/:id', validate({ params: idParamSchema }), adminController.getServiceItem);
router.post('/services', canEditServices, adminController.createServiceItem);
router.patch('/services/:id', canEditServices, validate({ params: idParamSchema }), adminController.updateServiceItem);
router.post('/services/:id/toggle', canEditServices, validate({ params: idParamSchema }), adminController.toggleServiceItem);
router.delete('/services/:id', canEditServices, validate({ params: idParamSchema }), adminController.deleteServiceItem);

// Tickets (alias paths)
router.get('/tickets/unread-count', adminController.unreadSupportTickets);
router.get('/tickets', validate({ query: supportTicketQuery }), adminController.listSupportTickets);
router.get('/tickets/:id', validate({ params: idParamSchema }), adminController.getSupportTicket);
router.post('/tickets/:id/messages', validate({ params: idParamSchema }), adminController.adminAddTicketMessage);
router.post('/tickets/:id/close', validate({ params: idParamSchema }), adminController.closeSupportTicket);
router.patch('/tickets/:id', validate({ params: idParamSchema }), adminController.updateSupportTicket);

router.get('/support-tickets/:id', validate({ params: idParamSchema }), adminController.getSupportTicket);
router.post('/support-tickets/:id/messages', validate({ params: idParamSchema }), adminController.adminAddTicketMessage);
router.patch('/support-tickets/:id', validate({ params: idParamSchema }), adminController.updateSupportTicket);

// Activation codes
router.post('/activation-codes', adminController.createActivationCodes);
router.get('/activation-codes', adminController.listActivationCodes);
router.post('/activation-codes/:id/revoke', validate({ params: idParamSchema }), adminController.revokeActivationCode);

// Manual notifications
router.post('/notifications/send', adminController.sendNotification);

export default router;
