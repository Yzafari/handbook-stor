import asyncHandler from '../utils/asyncHandler.util.js';
import { ok, created } from '../utils/response.util.js';
import {
  loginWithPhone,
  phoneLoginOrRegister,
  refresh,
  logout,
} from '../services/auth.service.js';
import { getActiveSubscriptionByPhoneNumber, toPublicSubscription } from '../services/subscription.service.js';
import { env } from '../config/env.js';

const REFRESH_COOKIE = 'refreshToken';
const REFRESH_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

// `secure` mirrors the validated COOKIE_SECURE setting. It must be off in local
// dev, otherwise the browser drops the cookie over plain HTTP and refresh
// looks broken for every mobile account.
function refreshCookieOptions() {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    path: '/',
    maxAge: REFRESH_COOKIE_MAX_AGE_MS,
  };
}

function setRefreshCookie(res, refreshToken) {
  if (refreshToken) res.cookie(REFRESH_COOKIE, refreshToken, refreshCookieOptions());
}

async function sendPhoneSession(res, session, isNewUser) {
  setRefreshCookie(res, session.refreshToken);
  const subscription = toPublicSubscription(
    await getActiveSubscriptionByPhoneNumber(session.user.phoneNumber),
  );
  if (isNewUser) {
    return created(res, { ...session, subscription }, 'ثبت‌نام با موفقیت انجام شد');
  }
  return ok(res, { ...session, subscription }, 'ورود موفق بود');
}

// The same sign-up flow the mobile app uses: a phone number plus a password
// creates one account and returns a session. The register route forces
// mode 'register', so an existing number is rejected with 409.
// No email and no SMS/OTP are involved.
export const phoneRegisterWeb = asyncHandler(async (req, res) => {
  const { isNewUser, ...session } = await phoneLoginOrRegister(
    {
      phoneNumber: req.body.phoneNumber,
      password: req.body.password,
      fullName: req.body.fullName,
      province: req.body.province,
      jobRole: req.body.jobRole,
      email: req.body.email,
      mode: 'register',
      platform: 'WEB',
    },
    req,
  );

  return await sendPhoneSession(res, session, isNewUser);
});

// Sign in with a phone number. mode 'auto' also creates the account on a new
// number, exactly like the mobile app; mode 'login' refuses unknown numbers.
export const phoneAuthWeb = asyncHandler(async (req, res) => {
  const { isNewUser, ...session } = await phoneLoginOrRegister(
    {
      phoneNumber: req.body.phoneNumber,
      password: req.body.password,
      fullName: req.body.fullName,
      province: req.body.province,
      jobRole: req.body.jobRole,
      email: req.body.email,
      mode: req.body?.mode ?? 'auto',
      platform: 'WEB',
    },
    req,
  );

  return sendPhoneSession(res, session, isNewUser);
});

// Login only: the number must already exist.
export const phoneLoginWeb = asyncHandler(async (req, res) => {
  const session = await loginWithPhone(
    { phoneNumber: req.body.phoneNumber, password: req.body.password, platform: 'WEB' },
    req,
  );

  return sendPhoneSession(res, session, false);
});

export const refreshWeb = asyncHandler(async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE] || req.body?.refreshToken || null;
  const session = await refresh(token, req);
  setRefreshCookie(res, session.refreshToken);
  return ok(res, { token: session.accessToken, user: session.user }, 'نشست تمدید شد');
});

export const logoutWeb = asyncHandler(async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE] || req.body?.refreshToken || null;
  await logout(token);
  const { maxAge, ...clearOptions } = refreshCookieOptions();
  res.clearCookie(REFRESH_COOKIE, clearOptions);
  return ok(res, null, 'خروج با موفقیت انجام شد');
});
