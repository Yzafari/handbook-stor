import asyncHandler from '../utils/asyncHandler.util.js';
import { ok } from '../utils/response.util.js';
import * as userService from '../services/user.service.js';
import * as safetyService from '../services/safety.service.js';
import { getMyFeatureAccess } from '../services/feature-access.service.js';

function parsePagination(query = {}) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 10));
  return { page, limit };
}

export const getMe = asyncHandler(async (req, res) => {
  const user = await userService.getMe(req.user.id);
  return ok(res, user);
});

export const updateMe = asyncHandler(async (req, res) => {
  const user = await userService.updateMe(req.user.id, req.body);
  return ok(res, { user }, 'پروفایل با موفقیت به‌روزرسانی شد');
});

export const uploadAvatar = asyncHandler(async (req, res) => {
  const result = await userService.saveAvatar(req.user.id, req.file);
  return ok(res, result, 'آواتار با موفقیت به‌روزرسانی شد');
});

export const getAccess = asyncHandler(async (req, res) => {
  return ok(res, await getMyFeatureAccess(req.user.id));
});

export const getDashboard = asyncHandler(async (req, res) => {
  const dashboard = await userService.getDashboard(req.user.id);
  return ok(res, dashboard);
});

export const getPayments = asyncHandler(async (req, res) => {
  const { page, limit } = parsePagination(req.query);
  const { data, meta } = await userService.listPayments(req.user.id, page, limit);
  return ok(res, data, undefined, meta);
});

export const getNotifications = asyncHandler(async (req, res) => {
  const { page, limit } = parsePagination(req.query);
  const { data, meta } = await userService.listNotifications(req.user.id, page, limit);
  return ok(res, data, undefined, meta);
});

export const readNotification = asyncHandler(async (req, res) => {
  const notificationId = req.params.id || req.params.notificationId;
  const notification = await userService.markNotificationRead(req.user.id, notificationId);
  return ok(res, notification, 'اعلان خوانده شد');
});

export const getNotificationChanges = asyncHandler(async (req, res) => {
  const result = await userService.listNotificationChanges(req.user.id, req.query.cursor, Number(req.query.limit || 100));
  return ok(res, result.items, undefined, { nextCursor: result.nextCursor, hasMore: result.hasMore });
});

export const readNotificationsBatch = asyncHandler(async (req, res) => {
  const result = await userService.markNotificationsRead(req.user.id, req.body);
  return ok(res, result, 'اعلان‌ها خوانده شدند');
});

export const recordNotificationReceipts = asyncHandler(async (req, res) => {
  const result = await userService.recordNotificationReceipts(req.user.id, req.params.id, req.body.events);
  return ok(res, result);
});

export const createSafetyMessage = asyncHandler(async (req, res) => {
  const message = await safetyService.createSafetyMessage(req.user.id, req.body);
  // res.status() only sets statusCode; ok() reuses it when it calls res.json().
  res.status(201);
  return ok(res, { message }, 'پیام ایمنی ثبت شد و در انتظار بررسی است');
});
