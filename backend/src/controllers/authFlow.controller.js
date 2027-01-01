import asyncHandler from '../utils/asyncHandler.util.js';
import { ok, created, AppError } from '../utils/response.util.js';
import * as svc from '../services/authFlow.service.js';
import prisma from '../config/database.js';

export const deviceRegisterHandler = asyncHandler(async (req, res) => {
  const result = await svc.deviceRegister(req.body, req);
  if (result.requires_activation_code) return ok(res, result, 'requires activation code');
  return ok(res, result, 'pending approval');
});

export const activateHandler = asyncHandler(async (req, res) => {
  const result = await svc.activate(req.body, req);
  return created(res, result, 'activated');
});

export const loginInitHandler = asyncHandler(async (req, res) => {
  const result = await svc.loginInit(req.body, req);
  return ok(res, result, 'login init');
});

export const verifySecurityAnswerHandler = asyncHandler(async (req, res) => {
  const result = await svc.verifySecurityAnswer(req.body, req);
  return ok(res, result, 'security answer verified');
});

export const verifyChallengeHandler = asyncHandler(async (req, res) => {
  const result = await svc.verifyChallenge(req.body, req);
  return ok(res, result, 'challenge verified');
});

export const issueChallengeHandler = asyncHandler(async (req, res) => {
  const result = await svc.issueChallenge(req.body, req);
  return ok(res, result, 'challenge issued');
});

export const redeemRecoveryCodeHandler = asyncHandler(async (req, res) => {
  const result = await svc.redeemRecoveryCode(req.body, req);
  return ok(res, result, 'recovery redeemed');
});

// Aliases
export const requestChallengeHandler = issueChallengeHandler;
export const createChallengeHandler = issueChallengeHandler;

export const listPendingLoginsHandler = asyncHandler(async (req, res) => {
  const userId = req.user?.id;
  const items = await svc.listPendingLogins(userId);
  return ok(res, items, 'pending logins');
});

export const approvePendingLoginHandler = asyncHandler(async (req, res) => {
  const result = await svc.approvePendingLogin(req.params.id, req);
  return ok(res, result, 'approved');
});

export const rejectPendingLoginHandler = asyncHandler(async (req, res) => {
  const result = await svc.rejectPendingLogin(req.params.id, req);
  return ok(res, result, 'rejected');
});

export const pendingLoginStatusHandler = asyncHandler(async (req, res) => {
  const pendingLoginId = req.query?.pending_login_id || req.query?.pendingLoginId || req.params?.id;
  const installationId = req.query?.installation_id || req.query?.installationId || req.headers?.['x-installation-id'];
  const timestamp = req.headers?.['x-device-timestamp'] ?? req.query?.timestamp ?? req.query?.ts ?? null;
  const signature = req.headers?.['x-device-signature'] ?? req.query?.signature ?? null;
  const result = await svc.getPendingLoginStatus(String(pendingLoginId || ''), {
    installationId: installationId ? String(installationId) : null,
    userId: req.user?.id || null,
    timestamp: timestamp != null ? String(timestamp) : null,
    signature: signature != null ? String(signature) : null,
  });
  return ok(res, result, 'pending login status');
});

export const meHandler = asyncHandler(async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.user.id } });
  return ok(res, user, 'me');
});
