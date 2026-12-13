import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '../auth/AuthContext';
import {
  computeGuestStatus,
  ensureGuestFirstLaunch,
  readGuestAccess,
  type GuestAccessStatus,
} from './guestAccess';

type GuestAccessValue = GuestAccessStatus & {
  loading: boolean;
  /** True only for a signed-out guest whose 7-day window has ended. */
  locked: boolean;
  refresh: () => Promise<void>;
};

const GuestAccessContext = createContext<GuestAccessValue | null>(null);

export function GuestAccessProvider({ children }: React.PropsWithChildren) {
  const { user, loading: authLoading } = useAuth();
  const [status, setStatus] = useState<GuestAccessStatus>(() => computeGuestStatus(null));
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      setStatus(await ensureGuestFirstLaunch());
    } catch {
      // A storage failure must not lock the app; the guest keeps full access.
      setStatus(computeGuestStatus(null));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Re-check the window when the app comes back to the foreground, so a guest
  // whose 7 days end while the app is open loses access without a restart.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void readGuestAccess().then(setStatus).catch(() => undefined);
    });
    return () => subscription.remove();
  }, []);

  const signedOut = !authLoading && !user;
  const locked = signedOut && !loading && status.expired;

  const value = useMemo(
    () => ({ ...status, loading: loading || authLoading, locked, refresh }),
    [status, loading, authLoading, locked, refresh],
  );

  return <GuestAccessContext.Provider value={value}>{children}</GuestAccessContext.Provider>;
}

export function useGuestAccess() {
  const context = useContext(GuestAccessContext);
  if (!context) throw new Error('useGuestAccess must be used inside GuestAccessProvider');
  return context;
}
