import asyncHandler from '../utils/asyncHandler.util.js';
import { ok } from '../utils/response.util.js';
import {
  requestPasswordReset,
  resetPassword as resetPasswordService,
  isEmailDeliveryConfigured,
} from '../services/password-reset.service.js';

export const forgotPassword = asyncHandler(async (req, res) => {
  const result = await requestPasswordReset({ identifier: req.body.identifier });
  return ok(res, result, result.message);
});

export const resetPassword = asyncHandler(async (req, res) => {
  const result = await resetPasswordService(
    { token: req.body.token, newPassword: req.body.newPassword },
    req,
  );
  return ok(res, result, result.message);
});

// Tells the UI whether email recovery works on this server, so it never shows
// a form that cannot send anything.
export const recoveryStatus = asyncHandler(async (req, res) => {
  return ok(res, {
    emailRecoveryEnabled: isEmailDeliveryConfigured(),
    adminAssisted: true,
  });
});
