import React, { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../utils/api.js';

/**
 * Single route guard used by AppRoutes.jsx.
 *
 * - No `allowedRoles`  -> any authenticated user may pass.
 * - With `allowedRoles` -> the user's role must be in the list, otherwise the
 *   request is redirected to /unauthorized (which AppRoutes.jsx registers).
 */
export default function ProtectedRoute({ allowedRoles }) {
  const { user, isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  const isAdmin = String(user?.role ?? '').toUpperCase() === 'ADMIN' || String(user?.role ?? '').toUpperCase() === 'SUPER_ADMIN';

  // Authenticated non-admin users without an active subscription may only use
  // the shop, subscription, profile and settings areas.
  const ALLOWED_WITHOUT_SUBSCRIPTION = ['/market', '/subscription', '/profile', '/settings', '/checkout', '/pricing', '/payment', '/tickets'];
  const [accessReason, setAccessReason] = useState(null);
  useEffect(() => {
    if (!isAuthenticated || !user || isAdmin) {
      setAccessReason(null);
      return;
    }
    let active = true;
    api.get('/users/me/access')
      .then((res) => {
        if (!active) return;
        setAccessReason(res?.data?.data?.reason ?? null);
      })
      .catch(() => { if (active) setAccessReason(null); });
    return () => { active = false; };
  }, [isAuthenticated, user?.id, isAdmin]);

  // نقش کاربر برای بررسیهای سطح دسترسی
  const userRole = String(user?.role ?? '').toUpperCase();

  // تا زمانی که وضعیت احراز هویت در حال بررسی است، لودینگ نمایش داده شود
  if (isLoading) {
    return (
      <div
        dir="rtl"
        className="flex min-h-[50vh] items-center justify-center"
        role="status"
        aria-live="polite"
      >
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 text-sm text-slate-600 shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          <span className="size-5 animate-spin rounded-full border-2 border-violet-600 border-t-transparent" />
          در حال بررسی نشست کاربری...
        </div>
      </div>
    );
  }

  // اگر کاربر احراز هویت نشده یا اطلاعات کاربر وجود ندارد، به صفحه لاگین هدایت شود
  if (!isAuthenticated || !user) {
    // Keep the full path (pathname + search) as a plain string so Login can hand
    // it straight to navigate(); object shapes were the reason the destination
    // was lost after signing in.
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  // Redirect non-subscribed users away from paid modules to the subscription page.
  if (isAuthenticated && user && !isAdmin && accessReason === 'NO_SUBSCRIPTION') {
    const allowed = ALLOWED_WITHOUT_SUBSCRIPTION.some((p) => location.pathname === p || location.pathname.startsWith(p + '/'));
    if (!allowed) {
      return <Navigate to="/subscription" replace />;
    }
  }

  // مسیرهای مدیریتی فقط برای ادمینها قابل دسترسی است
  if (location.pathname.startsWith('/admin') && !isAdmin) {
    return <Navigate to="/unauthorized" replace />;
  }

  // بررسی دسترسی بر اساس نقش کاربر (در صورت نیاز)
  if (allowedRoles) {
    const userRole = String(user.role ?? '').toUpperCase();
    const normalizedAllowedRoles = allowedRoles.map((role) => String(role).toUpperCase());

    if (!normalizedAllowedRoles.includes(userRole)) {
      return <Navigate to="/unauthorized" replace />;
    }
  }

  return <Outlet />;
}
