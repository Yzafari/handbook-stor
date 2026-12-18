import asyncHandler from '../utils/asyncHandler.util.js';
import { ok } from '../utils/response.util.js';
import * as service from '../services/device.service.js';

export const list = asyncHandler(async (req, res) => {
  const devices = await service.listDevices(req.user.id);
  return ok(res, devices);
});

export const register = asyncHandler(async (req, res) => {
  const result = await service.registerDevice({
    userId: req.user.id,
    platform: req.body?.platform,
    installationId: req.body?.installationId,
    deviceInfo: req.body?.deviceInfo || {},
    publicKey: req.body?.publicKey || null,
    fcmToken: req.body?.fcmToken,
    notificationPermission: req.body?.notificationPermission,
    ip: req.ip,
    userAgent: req.headers['user-agent'] || null,
  });
  return ok(res, result);
});

export const revoke = asyncHandler(async (req, res) => {
  const result = await service.revokeDevice({
    userId: req.user.id,
    deviceId: req.params.id,
    ip: req.ip,
    userAgent: req.headers['user-agent'] || null,
  });
  return ok(res, result);
});
