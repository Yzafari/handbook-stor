import asyncHandler from '../utils/asyncHandler.util.js';
import { ok, created } from '../utils/response.util.js';
import * as adminService from '../services/admin.service.js';
import { issuePasswordResetByAdmin } from '../services/password-reset.service.js';
import { sendPushToUser } from '../services/push.service.js';
import * as campaignService from '../services/notification-campaign.service.js';
import prisma from '../config/database.js';

export const getStats = asyncHandler(async (req, res) => {
  return ok(res, await adminService.getStats());
});

export const getRevenueSeries = asyncHandler(async (req, res) => {
  return ok(res, await adminService.getRevenueSeries(req.query));
});

export const getDashboardStats = asyncHandler(async (req, res) => {
  return ok(res, await adminService.getDashboardStats());
});

export const listUsers = asyncHandler(async (req, res) => {
  const result = await adminService.listUsers(req.query);
  return ok(res, result.items, undefined, result.meta);
});

export const getUserDetail = asyncHandler(async (req, res) => {
  return ok(res, await adminService.getUserDetail(req.params.id, req.user));
});

export const updateUser = asyncHandler(async (req, res) => {
  const user = await adminService.updateUser({
    id: req.params.id,
    actor: req.user,
    body: req.body,
    req,
  });

  return ok(res, { user });
});

export const issuePasswordReset = asyncHandler(async (req, res) => {
  const result = await issuePasswordResetByAdmin({
    actor: req.user,
    userId: req.params.id,
    req,
  });
  return ok(res, result, 'لینک بازیابی رمز صادر شد');
});

export const blockUser = asyncHandler(async (req, res) => {
  const user = await adminService.blockUser({
    id: req.params.id,
    actor: req.user,
    req,
  });

  return ok(res, { user });
});

export const unblockUser = asyncHandler(async (req, res) => {
  const user = await adminService.unblockUser({
    id: req.params.id,
    actor: req.user,
    req,
  });

  return ok(res, { user });
});

export const deleteUser = asyncHandler(async (req, res) => {
  const user = await adminService.deleteUser({
    id: req.params.id,
    actor: req.user,
    req,
  });

  return ok(res, { user });
});

export const resetUserSubscription = asyncHandler(async (req, res) => {
  const result = await adminService.resetUserSubscription({
    id: req.params.id,
    actor: req.user,
    req,
  });
  return ok(res, result);
});

export const resetUserAccount = asyncHandler(async (req, res) => {
  const result = await adminService.resetUserAccount({
    id: req.params.id,
    actor: req.user,
    req,
  });
  return ok(res, result, 'حساب کاربری ریفرش شد');
});

export const listUserDevices = asyncHandler(async (req, res) => {
  const result = await adminService.listUserDevices(req.params.id, req.query);
  return ok(res, result.items, undefined, result.meta);
});

export const checkSubscriptionCode = asyncHandler(async (req, res) => {
  return ok(res, await adminService.checkSubscriptionCode({ code: req.query.code, excludeId: req.query.excludeId }));
});

export const updateSubscriptionCode = asyncHandler(async (req, res) => {
  const subscription = await adminService.updateSubscriptionCode({
    id: req.params.id,
    body: req.body,
    actor: req.user,
    req,
  });
  return ok(res, { subscription });
});

export const grantGiftSubscription = asyncHandler(async (req, res) => {
  const subscription = await adminService.grantGiftSubscription({
    body: req.body,
    actor: req.user,
    req,
  });
  return ok(res, { subscription });
});

export const listSubscriptions = asyncHandler(async (req, res) => {
  const result = await adminService.listSubscriptions(req.query);
  return ok(res, result.items, undefined, result.meta);
});

export const getSubscriptionDetail = asyncHandler(async (req, res) => {
  return ok(res, await adminService.getSubscriptionDetail(req.params.id));
});

export const extendSubscription = asyncHandler(async (req, res) => {
  const subscription = await adminService.extendSubscription({
    id: req.params.id,
    body: req.body,
    actor: req.user,
    req,
  });
  return ok(res, { subscription });
});

export const updateSubscriptionDates = asyncHandler(async (req, res) => {
  const subscription = await adminService.updateSubscriptionDates({
    id: req.params.id,
    body: req.body,
    actor: req.user,
    req,
  });
  return ok(res, { subscription });
});

export const suspendSubscription = asyncHandler(async (req, res) => {
  const subscription = await adminService.suspendSubscription({
    id: req.params.id,
    body: req.body,
    actor: req.user,
    req,
  });
  return ok(res, { subscription });
});

export const resumeSubscription = asyncHandler(async (req, res) => {
  const subscription = await adminService.resumeSubscription({
    id: req.params.id,
    body: req.body,
    actor: req.user,
    req,
  });
  return ok(res, { subscription });
});

export const cancelSubscription = asyncHandler(async (req, res) => {
  const subscription = await adminService.cancelSubscriptionAdmin({
    id: req.params.id,
    body: req.body,
    actor: req.user,
    req,
  });
  return ok(res, { subscription });
});

export const activatePaidSubscription = asyncHandler(async (req, res) => {
  const subscription = await adminService.activatePaidSubscription({
    body: req.body,
    actor: req.user,
    req,
  });
  return ok(res, { subscription });
});

export const listPayments = asyncHandler(async (req, res) => {
  const result = await adminService.listPayments(req.query);
  return ok(res, result.items, undefined, result.meta);
});

export const getPaymentDetail = asyncHandler(async (req, res) => {
  return ok(res, await adminService.getPaymentDetail(req.params.id));
});

export const listAuditLogs = asyncHandler(async (req, res) => {
  const result = await adminService.listAuditLogs(req.query);
  return ok(res, result.items, undefined, result.meta);
});

export const listLoginAttempts = asyncHandler(async (req, res) => {
  const result = await adminService.listLoginAttempts(req.query);
  return ok(res, { items: result.items, summary: result.summary }, undefined, result.meta);
});

export const listSupportTickets = asyncHandler(async (req, res) => {
  const result = await adminService.listSupportTickets(req.query);
  return ok(res, result.items, undefined, result.meta);
});

export const replyToSupportTicket = asyncHandler(async (req, res) => {
  const ticket = await adminService.replyToSupportTicket({
    id: req.params.id,
    body: req.body,
    actor: req.user,
    req,
  });

  return ok(res, { ticket });
});

export const listSafetyMessages = asyncHandler(async (req, res) => {
  const result = await adminService.listSafetyMessages(req.query);
  return ok(res, result.items, undefined, result.meta);
});

export const updateSafetyMessageStatus = asyncHandler(async (req, res) => {
  const message = await adminService.updateSafetyMessageStatus({
    id: req.params.id,
    body: req.body,
    actor: req.user,
    req,
  });

  return ok(res, { message });
});

export const listUserActivity = asyncHandler(async (req, res) => {
  const result = await adminService.listUserActivity(req.params.id, req.query);
  return ok(res, { user: result.user, items: result.items }, undefined, result.meta);
});

export const listAllPlans = asyncHandler(async (req, res) => {
  return ok(res, await adminService.listAllPlans());
});

export const createPlan = asyncHandler(async (req, res) => {
  const plan = await adminService.createPlan({
    body: req.body,
    actor: req.user,
    req,
  });

  return created(res, { plan });
});

export const updatePlan = asyncHandler(async (req, res) => {
  const plan = await adminService.updatePlan({
    id: req.params.id,
    body: req.body,
    actor: req.user,
    req,
  });

  return ok(res, { plan });
});

export const deletePlan = asyncHandler(async (req, res) => {
  await adminService.deletePlan({
    id: req.params.id,
    actor: req.user,
    req,
  });

  return ok(res, null);
});

// Service categories (useful-links tabs) and items management.
export const listServiceCategories = asyncHandler(async (req, res) => {
  const svc = await import('../services/services.service.js');
  return ok(res, await svc.listAllCategories());
});

export const createServiceCategory = asyncHandler(async (req, res) => {
  const svc = await import('../services/services.service.js');
  const category = await svc.createServiceCategory({ data: req.body });
  return created(res, { category });
});

export const updateServiceCategory = asyncHandler(async (req, res) => {
  const svc = await import('../services/services.service.js');
  const category = await svc.updateServiceCategory({ id: req.params.id, data: req.body });
  return ok(res, { category });
});

export const deleteServiceCategory = asyncHandler(async (req, res) => {
  const svc = await import('../services/services.service.js');
  await svc.deleteServiceCategory({ id: req.params.id });
  return ok(res, null);
});

export const listServiceItems = asyncHandler(async (req, res) => {
  const items = await (await import('../services/services.service.js')).listAllServices(req.query);
  return ok(res, items);
});

export const getServiceItem = asyncHandler(async (req, res) => {
  const item = await (await import('../services/services.service.js')).getServiceById(req.params.id);
  return ok(res, item);
});

export const createServiceItem = asyncHandler(async (req, res) => {
  const svc = await import('../services/services.service.js');
  const item = await svc.createService({ data: req.body, actor: req.user });
  return created(res, { item });
});

export const updateServiceItem = asyncHandler(async (req, res) => {
  const svc = await import('../services/services.service.js');
  const item = await svc.updateService({ id: req.params.id, data: req.body, actor: req.user });
  return ok(res, { item });
});

export const toggleServiceItem = asyncHandler(async (req, res) => {
  const svc = await import('../services/services.service.js');
  const item = await svc.toggleService({ id: req.params.id, isActive: req.body.isActive, actor: req.user, reason: req.body.reason });
  return ok(res, { item });
});

export const deleteServiceItem = asyncHandler(async (req, res) => {
  const svc = await import('../services/services.service.js');
  await svc.deleteService({ id: req.params.id, actor: req.user });
  return ok(res, null);
});

import * as ticketService from '../services/ticket.service.js';

export const getSupportTicket = asyncHandler(async (req, res) => {
  const ticket = await adminService.getAdminSupportTicket(req.params.id);
  return ok(res, ticket);
});

export const unreadSupportTickets = asyncHandler(async (req, res) => {
  const unread = await adminService.countUnreadSupportTickets();
  return ok(res, { unread });
});

export const adminAddTicketMessage = asyncHandler(async (req, res) => {
  const isSuper = String(req.user?.role || '').toUpperCase() === 'SUPER_ADMIN';
  const msg = await ticketService.addMessageToTicket(
    req.params.id,
    req.body,
    isSuper ? 'SuperAdmin' : 'Admin',
    req.user?.id,
  );
  return created(res, msg, 'message added');
});

export const closeSupportTicket = asyncHandler(async (req, res) => {
  const ticket = await adminService.updateSupportTicket({
    id: req.params.id,
    body: { status: 'CLOSED' },
    actor: req.user,
    req,
  });
  return ok(res, ticket, 'ticket closed');
});

export const updateSupportTicket = asyncHandler(async (req, res) => {
  const ticket = await adminService.updateSupportTicket({ id: req.params.id, body: req.body, actor: req.user, req });
  return ok(res, ticket);
});

export const createActivationCodes = asyncHandler(async (req, res) => {
  const codes = await adminService.createActivationCodes({ body: req.body, actor: req.user, req });
  return created(res, { codes });
});

export const listActivationCodes = asyncHandler(async (req, res) => {
  const result = await adminService.listActivationCodes(req.query);
  return ok(res, result.items, undefined, result.meta);
});

export const revokeActivationCode = asyncHandler(async (req, res) => {
  const code = await adminService.revokeActivationCode(req.params.id);
  return ok(res, code);
});

export const sendNotification = asyncHandler(async (req, res) => {
  // Minimal: store admin notification; real push optional
  const { default: p } = await import('../config/database.js');
  const n = await p.adminNotification.create({
    data: {
      type: req.body.type || 'Other',
      payload: req.body.payload || req.body,
    },
  });
  return created(res, n, 'sent');
});

export const pushTest = asyncHandler(async (req, res) => {
  const title = (req.body && req.body.title) || 'اعلان تست';
  const body = (req.body && req.body.body) || 'این یک اعلان تست است';
  const severity = (req.body && req.body.severity) || 'NORMAL';
  const result = await sendPushToUser(String(req.user.id), {
    title,
    body,
    type: 'GENERAL',
    targetType: 'GENERAL',
    severity,
  });
  return ok(res, result, 'push test sent');
});

function buildAudience(body = {}) {
  return {
    mode: 'FILTER',
    provinces: Array.isArray(body.provinces) ? body.provinces : [],
    jobRoles: Array.isArray(body.jobRoles) ? body.jobRoles : [],
    excludeProvinces: Array.isArray(body.excludeProvinces) ? body.excludeProvinces : [],
    excludeJobRoles: Array.isArray(body.excludeJobRoles) ? body.excludeJobRoles : [],
    userIds: [],
  };
}

export const targetedPreview = asyncHandler(async (req, res) => {
  const audience = buildAudience(req.body);
  const result = await campaignService.previewAudience(req.user, audience);
  return ok(res, { matchedCount: result.matchedCount, sample: result.sample });
});

export const targetedSend = asyncHandler(async (req, res) => {
  const title = String(req.body?.title || '').trim();
  const body = String(req.body?.body || '').trim();
  if (!title || !body) throw new Error('title and body are required');
  const audience = buildAudience(req.body);
  const preview = await campaignService.previewAudience(req.user, audience);
  const campaign = await campaignService.createCampaign({
    actor: req.user,
    body: {
      title,
      body,
      type: 'TARGETED_ALERT',
      priority: req.body?.severity || 'NORMAL',
      audience,
      link: null,
    },
    req,
  });
  await campaignService.sendNowCampaign({ actor: req.user, id: campaign.id, req });
  await campaignService.processDueCampaigns();
  const createdCount = await prisma.notification.count({ where: { campaignId: campaign.id } });
  return ok(res, { campaignId: campaign.id, matchedCount: preview.matchedCount, createdCount });
});
