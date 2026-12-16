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
import { phoneAuthWeb, phoneLoginWeb, phoneRegisterWeb } from '../controllers/auth.web.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { authLimiter, sessionLimiter } from '../middlewares/rateLimit.middleware.js';
import { csrfProtect } from '../middlewares/security.middleware.js';
import { issueCsrfToken } from '../middlewares/security.middleware.js';
import { validate } from '../middlewares/validation.middleware.js';
import { registerSchema, loginSchema, changePasswordSchema, phoneAuthSchema } from '../validators/auth.validator.js';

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

router.get('/csrf-token', issueCsrfToken);
router.post('/csrf-token', issueCsrfToken); // backward compatibility
router.post('/refresh', sessionLimiter, csrfProtect, refreshHandler);
router.post('/logout', sessionLimiter, csrfProtect, logoutHandler);
router.post('/change-password', authLimiter, authenticate, validate(changePasswordSchema), changePasswordHandler);
router.post('/account/delete', authLimiter, authenticate, deleteAccountHandler);
router.get('/account/export', authLimiter, authenticate, exportAccountHandler);

export default router;
