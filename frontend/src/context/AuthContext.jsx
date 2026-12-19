import React, {
  createContext,
  useCallback,
  useContext,
  useState,
  useEffect,
  useMemo,
  useRef,
} from 'react';

import { api, setAccessToken, refreshSession, ensureCsrfToken } from '../utils/api';
import { logout as logoutSession } from '../services/auth.service';
import { connectRealtime, disconnectRealtime } from '../utils/realtime';

export const AuthContext = createContext(null);

// The backend sends a single `role` string, but older payloads and tests use a
// `roles` array. Normalizing both here keeps every caller free of that detail.
function rolesOf(user) {
  if (!user) return [];
  const raw = Array.isArray(user.roles) ? user.roles : [user.role];
  return raw
    .filter((role) => typeof role === 'string' && role.trim())
    .map((role) => role.trim().toUpperCase());
}

// Mobile accounts can be phone-only (email is null), so an identifier is
// accepted when either email or phone is present.
const isValidUser = (user) =>
  Boolean(
    user &&
      typeof user === 'object' &&
      user.id &&
      (user.email || user.phone || user.phoneNumber) &&
      user.role,
  );

function extractUser(response) {
  const data = response?.data?.data;
  const user = data?.user ?? data;

  if (!isValidUser(user)) {
    throw new Error('اطلاعات کاربر از سرور دریافت نشد یا ناقص است.');
  }

  return user;
}

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // مانع از آن می‌شود که پاسخ قدیمی بررسی نشست،
  // نتیجه ورود یا خروج جدید را بازنویسی کند.
  const authVersion = useRef(0);

  useEffect(() => {
    const handleForcedLogout = () => {
      authVersion.current += 1;
      disconnectRealtime();
      setUser(null);
      setAccessToken(null);
      setLoading(false);
    };
    window.addEventListener('auth:logout', handleForcedLogout);
    return () => window.removeEventListener('auth:logout', handleForcedLogout);
  }, []);

  useEffect(() => {
    let mounted = true;
    const currentVersion = authVersion.current;

    const checkAuth = async () => {
      try {
        // مرحله 1: تمدید نشست با همان منطق مشترک utils/api.js
        // (CSRF + refresh + ذخیره توکن، همه در یک نقطه).
        const refreshResult = await refreshSession();
        const refreshedUser = refreshResult?.user;
        if (refreshResult?.token) connectRealtime(refreshResult.token);

        // مرحله 2: اگر پاسخ رفرش کاربر را برنگرداند، آن را از سرور می‌گیریم.
        let currentUser = refreshedUser;
        if (!isValidUser(currentUser)) {
          const response = await api.get('/users/me');
          const payload = response?.data?.data;
          currentUser = payload?.user ?? payload;
        }

        // مرحله 3: بررسی معتبر بودن اطلاعات کاربر
        if (!isValidUser(currentUser)) {
          throw new Error('اطلاعات کاربر از سرور دریافت نشد یا ناقص است.');
        }

        // مرحله 4: بررسی فعال بودن کامپوننت
        if (!mounted || authVersion.current !== currentVersion) {
          return;
        }

        // مرحله 5: تنظیم کاربر (توکن قبلاً توسط refreshSession ست شده است)
        setUser(currentUser);
      } catch (error) {
        // اگر رفرش ناموفق بود (یا کاربر لاگین نبود)، نشست پاک می‌شود
        if (mounted && authVersion.current === currentVersion) {
          setUser(null);
          setAccessToken(null);
        }
      } finally {
        if (mounted && authVersion.current === currentVersion) {
          setLoading(false);
        }
      }
    };

    checkAuth();

    return () => {
      mounted = false;
    };
  }, []);

  const login = useCallback(async (identifier, password) => {
    try {
      const raw = String(identifier ?? '').trim();
      const normalized = raw
        .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
        .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
        .replace(/[\s-]+/g, '');
      const isPhone = /^(\+98|0098|0)?9\d{9}$/.test(normalized);

      const response = isPhone
        ? await api.post('/auth/phone', {
            phoneNumber: normalized,
            password,
            mode: 'login',
          })
        : await api.post('/auth/login', {
            email: raw.toLowerCase(),
            password,
          });

      const currentUser = extractUser(response);
      const token = response?.data?.data?.token || response?.data?.data?.accessToken;

      if (!token) {
        throw new Error('توکن ورود از سرور دریافت نشد.');
      }

      authVersion.current += 1;

      setAccessToken(token);
      connectRealtime(token);

      setUser(currentUser);
      setLoading(false);

      return currentUser;
    } catch (error) {
      // هرگز فرم را در حالت انتظار رها نکن؛ خطا دوباره پرتاب میشود
      // تا LoginForm پیام مناسب را نشان دهد.
      setLoading(false);
      throw error;
    }
  }, []);

  const register = useCallback(async (userData) => {
    const response = await api.post('/auth/register', userData);
    // Registration creates the account but does not issue an access token.
    // Do not mark this user authenticated until the explicit login succeeds.
    return extractUser(response);
  }, []);

  const hasRole = useCallback(
    (role) => typeof role === 'string' && role.trim() !== '' && rolesOf(user).includes(role.trim().toUpperCase()),
    [user],
  );

  const hasAnyRole = useCallback(
    (...roles) => {
      const owned = rolesOf(user);
      return roles
        .flat()
        .some((role) => typeof role === 'string' && owned.includes(role.trim().toUpperCase()));
    },
    [user],
  );

  const logout = useCallback(async () => {
    try {
      const csrfToken = await ensureCsrfToken();
      await logoutSession(csrfToken);
    } catch (error) {
      // شکست شبکه یا CSRF نباید مانع پاک شدن نشست محلی شود.
    } finally {
      authVersion.current += 1;
      disconnectRealtime();
      setUser(null);
      setAccessToken(null);
    }
  }, []);

  // مقدار پایدار: بدون useMemo هر رندر Provider یک آبجکت جدید میسازد و
  // همهی مصرفکنندهها را دوباره رندر میکند.
  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isLoading: loading,
      hasRole,
      hasAnyRole,
      login,
      register,
      logout,
      setUser,
    }),
    [user, loading, hasRole, hasAnyRole, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth باید داخل AuthProvider استفاده شود');
  }

  return context;
};
