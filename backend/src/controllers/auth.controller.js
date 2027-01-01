import prisma from '../config/database.js';
import asyncHandler from '../utils/asyncHandler.util.js';
import { ok, created, AppError } from '../utils/response.util.js';
import {
  register,
  login,
  refresh,
  logout,
  changePassword,
  deleteAccount,
} from '../services/auth.service.js';
import { env } from '../config/env.js';

const REFRESH_COOKIE = 'refreshToken';
const REFRESH_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

// `secure` must be off in local dev, otherwise the browser silently drops the
// cookie over plain HTTP and refresh/logout appear broken.
function refreshCookieOptions() {
  return {
    httpOnly: true,
    // Mirrors the validated COOKIE_SECURE setting instead of NODE_ENV, so a
    // production deployment that terminates TLS upstream can choose its cookie
    // policy explicitly and dev over plain HTTP is never silently broken.
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    path: '/',
    maxAge: REFRESH_COOKIE_MAX_AGE_MS,
  };
}


// The refresh token lives in an httpOnly cookie, so the browser cannot read it.
// Fall back to the body only for non-browser clients (mobile, server-to-server).
function readRefreshToken(req) {
  return req.cookies?.[REFRESH_COOKIE] || req.body?.refreshToken || null;
}

export const registerHandler = asyncHandler(async (req, res) => {
  const user = await register(req.body);
  return created(res, user, 'User registered successfully');
});

export const loginHandler = asyncHandler(async (req, res) => {
  const isMobile = String(req.body?.platform ?? '').toUpperCase() === 'MOBILE';
  const authResult = await login({ ...req.body, platform: isMobile ? 'MOBILE' : 'WEB' }, req);
  
  const { accessToken, refreshToken, user } = authResult;

  if (!refreshToken) {
    throw new Error('Refresh token is missing from auth service response!');
  }

  res.cookie(REFRESH_COOKIE, refreshToken, refreshCookieOptions());
  // Native apps cannot read the httpOnly cookie, so they get the refresh token
  // in the body when they identify themselves as mobile.
  return ok(res, isMobile ? { token: accessToken, refreshToken, user } : { token: accessToken, user }, 'Logged in successfully');
});

export const refreshHandler = asyncHandler(async (req, res) => {
  const { accessToken, refreshToken, user } = await refresh(readRefreshToken(req), req);

  res.cookie(REFRESH_COOKIE, refreshToken, refreshCookieOptions());
  return ok(res, { token: accessToken, user }, 'Token refreshed successfully');
});

export const logoutHandler = asyncHandler(async (req, res) => {
  await logout(readRefreshToken(req));

  const { maxAge, ...clearOptions } = refreshCookieOptions();
  res.clearCookie(REFRESH_COOKIE, clearOptions);
  return ok(res, null, 'Logged out successfully');
});

export const changePasswordHandler = asyncHandler(async (req, res) => {
  // Always use the authenticated identity. Never trust a userId from the body:
  // doing so lets any logged-in user change another account's password.
  await changePassword(req.user.id, req.body.currentPassword, req.body.newPassword, req);
  return ok(res, null, 'Password changed successfully');
});

export const deleteAccountHandler = asyncHandler(async (req, res) => {
  await deleteAccount(req.user.id);
  return ok(res, null, 'Account deletion completed');
});

export const exportAccountHandler = asyncHandler(async (req, res) => {
  const userId = req.user.id;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      jobRole: true,
      province: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'کاربر یافت نشد');
  }
  return ok(res, user, 'Account data exported successfully');
});
