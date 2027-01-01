import express from 'express';
import {
  registerHandler,
  loginHandler,
  refreshHandler,
  logoutHandler,
  changePasswordHandler,
  deleteAccountHandler,
  exportAccountHandler,
} from '../controllers/auth.controller.js';
import * as authFlow from '../controllers/authFlow.controller.js';
import { phoneAuthWeb, phoneLoginWeb, phoneRegisterWeb } from '../controllers/auth.web.js';
import { authenticate, optionalAuthenticate } from '../middlewares/auth.middleware.js';
import { authLimiter, sessionLimiter, pendingLoginLimiter, pendingLoginStatusLimiter } from '../middlewares/rateLimit.middleware.js';
import { csrfProtect } from '../middlewares/security.middleware.js';
import { issueCsrfToken } from '../middlewares/security.middleware.js';
import { validate } from '../middlewares/validation.middleware.js';
import { registerSchema, loginSchema, changePasswordSchema, phoneAuthSchema, forgotPasswordSchema, resetPasswordSchema } from '../validators/auth.validator.js';
import * as passwordResetController from '../controllers/password-reset.controller.js';

const router = express.Router();

router.post('/register', authLimiter, validate(registerSchema), registerHandler);
router.post('/login', authLimiter, validate(loginSchema), loginHandler);

// Phone sign-in for web. The password is the only secret; no email is required
// and no SMS/OTP is sent. The refresh token stays in an httpOnly cookie.
router.post('/phone', authLimiter, validate(phoneAuthSchema), phoneAuthWeb);
// Sign up a phone-only account on web, then return its session.
router.post(
  '/phone/register',
  authLimiter,
  validate(phoneAuthSchema),
  phoneRegisterWeb,
);

// Password recovery without SMS: one-time email link when SMTP is configured,
// or a super-admin issued link. Responses never reveal if an account exists.
router.get('/password-recovery/status', passwordResetController.recoveryStatus);
router.post('/forgot-password', authLimiter, validate(forgotPasswordSchema), passwordResetController.forgotPassword);
router.post('/reset-password', authLimiter, validate(resetPasswordSchema), passwordResetController.resetPassword);

router.get('/csrf-token', issueCsrfToken);
router.post('/csrf-token', issueCsrfToken); // backward compatibility
router.post('/refresh', sessionLimiter, csrfProtect, refreshHandler);
router.post('/logout', sessionLimiter, csrfProtect, logoutHandler);
router.post('/change-password', authLimiter, authenticate, validate(changePasswordSchema), changePasswordHandler);
router.post('/account/delete', authLimiter, authenticate, deleteAccountHandler);
router.get('/account/export', authLimiter, authenticate, exportAccountHandler);

// Passwordless device flow (Phase 1-2)
router.post('/device/register', authLimiter, authFlow.deviceRegisterHandler);
router.post('/activate', authLimiter, authFlow.activateHandler);
router.post('/login/init', authLimiter, authFlow.loginInitHandler);
router.post('/login/security-answer', authLimiter, authFlow.verifySecurityAnswerHandler);
router.post('/login/verify-challenge', authLimiter, authFlow.verifyChallengeHandler);
router.post('/login/challenge', authLimiter, authFlow.issueChallengeHandler);
router.post('/login/issue-challenge', authLimiter, authFlow.issueChallengeHandler);
router.post('/device/challenge', authLimiter, authFlow.issueChallengeHandler);
router.post('/challenge', authLimiter, authFlow.issueChallengeHandler);
router.post('/recovery/redeem', authLimiter, authFlow.redeemRecoveryCodeHandler);
router.post('/recovery', authLimiter, authFlow.redeemRecoveryCodeHandler);
router.post('/recover', authLimiter, authFlow.redeemRecoveryCodeHandler);
router.get('/me', authenticate, authFlow.meHandler);

// Pending login approvals (requires auth)
router.get('/pending-logins', pendingLoginLimiter, authenticate, authFlow.listPendingLoginsHandler);
router.post('/pending-logins/:id/approve', authLimiter, authenticate, authFlow.approvePendingLoginHandler);
router.post('/pending-logins/:id/reject', authLimiter, authenticate, authFlow.rejectPendingLoginHandler);
// Initiating device polls the status of its own pending login. Requires either
// an authenticated owner or a signed proof from the initiating device key.
// Never returns tokens or secrets.
router.get('/login/status', pendingLoginStatusLimiter, optionalAuthenticate, authFlow.pendingLoginStatusHandler);

export default router;
