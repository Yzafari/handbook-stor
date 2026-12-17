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
} from '../validators/admin.validator.js';

import * as adminController from '../controllers/admin.controller.js';

const router = Router();

router.use(authenticate);
router.use(authorizeRoles(ROLES.ADMIN, ROLES.SUPER_ADMIN));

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

// مدیریت وضعیت حسابها فقط برای مدیر ارشد مجاز است
// Issue a one-time password recovery link for accounts without a usable email.
// Only SUPER_ADMIN can call this, and the action is written to the audit log.
router.post(
  '/users/:id/password-reset',
  authorizeRoles(ROLES.SUPER_ADMIN),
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

router.get(
  '/support-tickets',
  validate({ query: supportTicketQuery }),
  adminController.listSupportTickets,
);
router.post(
  '/support-tickets/:id/reply',
  authorizeRoles(ROLES.SUPER_ADMIN),
  validate({ params: idParamSchema, body: replyTicketSchema }),
  adminController.replyToSupportTicket,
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

export default router;
