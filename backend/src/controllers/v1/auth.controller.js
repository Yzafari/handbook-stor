import asyncHandler from '../../utils/asyncHandler.util.js';
import { ok, created } from '../../utils/response.util.js';
import { loginWithPhone } from '../../services/auth.service.js';
import {
  register,

  login,
  refresh,
  logout,
  changePassword,
  phoneLoginOrRegister,
  registerWithPhone,
} from '../../services/auth.service.js';
import { getActiveSubscriptionByPhoneNumber, toPublicSubscription } from '../../services/subscription.service.js';

function readRefreshToken(req) { return req.body?.refreshToken ?? null; }

export const registerMobile = asyncHandler(async (req, res) => {
  // Mobile sign-in is phone-based: /api/v1/auth/register creates a phone
  // account. It must not go through register(), which requires an email and
  // would fail for an account that has none.
  const { email, phone, password, ...profile } = req.body;

  if (!phone) {
    // Fallback for clients that still send an email.
    const user = await register(req.body);
    // Sign the new account in immediately, as the client expects a session.
    const result = await login({ email, password }, req);
    return created(
      res,
      {
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
        tokenType: 'Bearer',
        user: result.user,
      },
      'ثبت‌نام با موفقیت انجام شد',
    );
  }

  await registerWithPhone({ phoneNumber: phone, password, ...profile });
  // Sign the new account in immediately: the client would otherwise have to
  // make a second request, and a failure between the two calls left a
  // freshly registered user without a usable session.
  const result = await loginWithPhone({ phoneNumber: phone, password, platform: 'MOBILE' }, req);
  return created(
    res,
    {
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      tokenType: 'Bearer',
      user: result.user,
    },
    'ثبت‌نام با موفقیت انجام شد',
  );
});

/**
 * Phone-number sign-in. If the number has no account, one is created and the
 * user is signed in at once (mode 'register' forces a new account, 'login'
 * refuses an unknown number). The response also carries the subscription that
 * belongs to this phone number, so the app can show access state right away.
 */
export const phoneAuthMobile = asyncHandler(async (req, res) => {
  const { isNewUser, ...session } = await phoneLoginOrRegister({ ...req.body, platform: 'MOBILE' }, req);
  const subscription = toPublicSubscription(
    await getActiveSubscriptionByPhoneNumber(session.user.phoneNumber),
  );
  const payload = {
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
    tokenType: 'Bearer',
    user: session.user,
    subscription,
    isNewUser,
  };
  if (isNewUser) return created(res, payload, 'ثبت‌نام با موفقیت انجام شد');
  return ok(res, payload, 'ورود موفق بود');
});

export const loginMobile = asyncHandler(async (req, res) => {
  const result = await login({ ...req.body, platform: 'MOBILE' }, req);
  return ok(res, {
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    tokenType: 'Bearer',
    user: result.user,
  }, 'ورود موفق بود');
});

export const refreshMobile = asyncHandler(async (req, res) => {
  const result = await refresh(readRefreshToken(req), req);
  return ok(res, {
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    tokenType: 'Bearer',
    user: result.user,
  }, 'نشست تمدید شد');
});

export const logoutMobile = asyncHandler(async (req, res) => {
  await logout(readRefreshToken(req));
  return ok(res, null, 'خروج با موفقیت انجام شد');
});

export const changePasswordMobile = asyncHandler(async (req, res) => {
  await changePassword(req.user.id, req.body.currentPassword, req.body.newPassword, req);
  return ok(res, null, 'رمز عبور تغییر کرد');
});
