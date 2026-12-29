import React, { useEffect } from 'react';
import { usePathname, useRouter } from 'expo-router';
import { useGuestAccess } from './GuestAccessContext';

// After the 7-day guest window, these routes stay open. Home is the launcher:
// it shows the lock notice and the way to the market.
const GUEST_ALLOWED_PATHS = ['/market', '/login', '/signup', '/guest-locked', '/profile', '/settings'];

export function isGuestAllowedPath(pathname: string): boolean {
  const path = (pathname || '/').split('?')[0];
  if (path === '/') return true;
  return GUEST_ALLOWED_PATHS.some((allowed) => path === allowed || path.startsWith(`${allowed}/`));
}

/** Redirects an expired guest to the lock screen. */
export function GuestGuard({ children }: React.PropsWithChildren) {
  const { locked, loading } = useGuestAccess();
  const pathname = usePathname();
  const router = useRouter();
  const allowed = isGuestAllowedPath(pathname);

  useEffect(() => {
    if (loading || !locked) return;
    if (allowed) return;
    router.replace('/guest-locked');
  }, [loading, locked, allowed, router]);

  // Do not mount a protected screen while the guest window is still loading,
  // or after it is known to be locked. This stops protected API calls (which
  // return 401 for guests) from firing before the redirect to /guest-locked.
  if (!allowed && (loading || locked)) return null;

  return <>{children}</>;
}
