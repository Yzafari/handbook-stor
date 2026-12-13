import React, { useEffect } from 'react';
import { usePathname, useRouter } from 'expo-router';
import { useGuestAccess } from './GuestAccessContext';

// After the 7-day guest window, these routes stay open. Home is the launcher:
// it shows the lock notice and the way to the market.
const GUEST_ALLOWED_PATHS = ['/market', '/login', '/signup', '/guest-locked', '/settings', '/connection-test'];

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

  useEffect(() => {
    if (loading || !locked) return;
    if (isGuestAllowedPath(pathname)) return;
    router.replace('/guest-locked');
  }, [loading, locked, pathname, router]);

  return <>{children}</>;
}
