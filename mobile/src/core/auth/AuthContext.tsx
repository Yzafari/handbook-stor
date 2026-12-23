import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import type { AppStateStatus } from 'react-native';
import { login as performLogin, logout as performLogout, register as performRegister, restoreAuthenticatedUser } from '../network/auth';
import type { AuthUser, RegisterInput } from '../network/auth';
import { startAutoSync } from '../sync/autoSync';
import { api, getAccessToken, restoreSession, setAccessToken, setAuthExpiredHandler } from '../network/api';
import { connectRealtime, disconnectRealtime } from '../realtime';
import { readCachedUser, readRefreshToken, saveCachedUser, saveRefreshToken } from '../security/secureTokens';
import { clearLocalArtifacts } from '../database/clearLocalArtifacts';
import { stopPendingLoginBridge } from '../push/notificationBridge';
import { clearDeviceKeys } from '../security/deviceKeys';
import { clearInstallationId } from '../security/installationId';

// 'offline-unverified': a cached user exists but no successful session has been confirmed.
// Such a user must not open protected documents.
export type AuthStatus = 'loading' | 'authenticated' | 'offline-unverified' | 'signed-out';

type AuthContextValue = {
  user: AuthUser | null;
  loading: boolean;
  status: AuthStatus;
  login: (phoneNumber: string, password: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  completePasswordlessLogin: (session: { accessToken: string; refreshToken: string }) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (patch: { fullName?: string; phone?: string; province?: string; jobRole?: string }) => Promise<void>;
  applyAvatar: (avatarUrl: string) => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: React.PropsWithChildren) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionAuthenticated, setSessionAuthenticated] = useState(false);
  const userRef = useRef<AuthUser | null>(user);
  userRef.current = user;

  useEffect(() => {
    setAuthExpiredHandler(() => { setSessionAuthenticated(false); setUser(null); });
    return () => setAuthExpiredHandler(null);
  }, []);

  useEffect(() => {
    let active = true;
    restoreAuthenticatedUser().then(async restored => {
      if (active) {
        setSessionAuthenticated(Boolean(restored));
        setUser(restored ?? await readCachedUser());
      }
    })
      .catch(() => { if (active) setUser(null); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!sessionAuthenticated || !user?.id) {
      disconnectRealtime();
      return undefined;
    }
    const token = getAccessToken();
    if (token) connectRealtime(token, user.id);
    return () => disconnectRealtime();
  }, [sessionAuthenticated, user?.id]);

  useEffect(() => {
    if (!sessionAuthenticated || !user?.id) return;
    return startAutoSync(user.id);
  }, [sessionAuthenticated, user?.id]);

  useEffect(() => {
    if (sessionAuthenticated || loading) return;
    let active = true;
    let interval: ReturnType<typeof setInterval> | null = null;

    const stopInterval = () => {
      if (interval !== null) {
        clearInterval(interval);
        interval = null;
      }
    };

    const retry = async () => {
      // Without a refresh token there is nothing to restore, so stop polling.
      if (!(await readRefreshToken())) {
        stopInterval();
        return;
      }
      const restored = await restoreAuthenticatedUser();
      if (active && restored) {
        setUser(restored);
        setSessionAuthenticated(true);
      }
    };

    const subscription = AppState.addEventListener('change', (state: AppStateStatus) => { if (state === 'active') void retry(); });

    // Start the 60s interval only when a refresh token exists.
    void readRefreshToken().then(hasToken => {
      if (active && hasToken) {
        interval = setInterval(() => { if (AppState.currentState === 'active') void retry(); }, 60_000);
      }
    });

    return () => { active = false; stopInterval(); subscription.remove(); };
  }, [sessionAuthenticated, loading]);

  const login = useCallback(async (phoneNumber: string, password: string) => {
    const previousUserId = userRef.current?.id;
    const authenticated = await performLogin(phoneNumber, password);
    if (previousUserId && previousUserId !== authenticated.id) {
      await clearLocalArtifacts(previousUserId);
    }
    setUser(authenticated);
    setSessionAuthenticated(true);
  }, []);

  const register = useCallback(async (input: RegisterInput) => {
    const previousUserId = userRef.current?.id;
    const authenticated = await performRegister(input);
    if (previousUserId && previousUserId !== authenticated.id) {
      await clearLocalArtifacts(previousUserId);
    }
    setUser(authenticated);
    setSessionAuthenticated(true);
  }, []);

  const completePasswordlessLogin = useCallback(async (session: { accessToken: string; refreshToken: string }) => {
    setAccessToken(session.accessToken);
    await saveRefreshToken(session.refreshToken);
    let authenticatedUser: AuthUser | null = null;
    try {
      const response = await api.get('/users/me');
      const raw = response.data?.data ?? response.data;
      if (raw?.id) {
        authenticatedUser = {
          id: String(raw.id),
          email: typeof raw.email === 'string' ? raw.email : null,
          phoneNumber: typeof raw.phone === 'string' ? raw.phone : (typeof raw.phoneNumber === 'string' ? raw.phoneNumber : null),
          name: String(raw.name ?? raw.fullName ?? ''),
          role: (raw.role === 'ADMIN' || raw.role === 'SUPER_ADMIN') ? raw.role : 'USER',
          jobRole: typeof raw.jobRole === 'string' ? raw.jobRole : null,
          province: typeof raw.province === 'string' ? raw.province : null,
          avatarUrl: typeof raw.avatarUrl === 'string' ? raw.avatarUrl : null,
        };
        setUser(authenticatedUser);
        await saveCachedUser(authenticatedUser);
      }
    } catch {
      // The session tokens are valid even if the profile fetch failed.
    }
    setSessionAuthenticated(true);
  }, []);

  const updateProfile = useCallback(async (patch: { fullName?: string; phone?: string; province?: string; jobRole?: string }) => {
    const response = await api.patch('/users/me', patch);
    const updated = response.data?.data?.user as AuthUser | undefined;
    if (!updated) return;

    // The PATCH above succeeded with a valid access token, so the user is
    // authenticated. Refreshing the session here is best-effort: a transient
    // network failure while calling /auth/refresh must not sign the user out
    // or stop auto-sync. Only a successful refresh updates the cached user and
    // (re)confirms the session; a failed one leaves `sessionAuthenticated`
    // untouched. If the refresh token was actually rejected, the API layer
    // clears it and the auth-expired handler flips `sessionAuthenticated` on
    // the next 401 response.
    let current: AuthUser = updated;
    try {
      const refreshed = await restoreSession();
      const refreshedUser = refreshed?.user as AuthUser | undefined;
      if (refreshedUser) {
        current = refreshedUser;
        setSessionAuthenticated(true);
      }
    } catch {
      // Transient failure: keep the existing session state.
    }

    setUser(current);
    await saveCachedUser(current);
  }, []);

  const applyAvatar = useCallback(async (avatarUrl: string) => {
    const current = userRef.current;
    if (!current) return;
    const next = { ...current, avatarUrl };
    setUser(next);
    await saveCachedUser(next);
  }, []);

  const logout = useCallback(async () => {
    const userId = userRef.current?.id;
    try { await performLogout(); }
    finally {
      // Stop web polling/timers/listeners and clear browser device keys.
      try { stopPendingLoginBridge(); } catch { /* ignore */ }
      if (Platform.OS === 'web') {
        try { await clearDeviceKeys(); } catch { /* ignore */ }
        try { await clearInstallationId(); } catch { /* ignore */ }
      }
      setUser(null);
      setSessionAuthenticated(false);
      if (userId) {
        try { await clearLocalArtifacts(userId); } catch { /* ignore */ }
      }
    }
  }, []);

  const status: AuthStatus = loading
    ? 'loading'
    : !user
      ? 'signed-out'
      : sessionAuthenticated
        ? 'authenticated'
        : 'offline-unverified';

  const value = useMemo(
    () => ({ user, loading, status, login, register, completePasswordlessLogin, logout, updateProfile, applyAvatar }),
    [user, loading, status, login, register, completePasswordlessLogin, logout, updateProfile, applyAvatar],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
