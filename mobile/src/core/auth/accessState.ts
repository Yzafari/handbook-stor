/**
 * Access state machine for the mandatory authentication + subscription flow.
 * Pure helpers so they can be tested without React Native.
 */
export type AccessState =
  | 'loading'
  | 'UNAUTHENTICATED'
  | 'TRIAL_ACTIVE'
  | 'PLAN_ACTIVE'
  | 'EXPIRED_LIMITED';

export const PUBLIC_AUTH_PATHS = ['/login', '/signup', '/passwordless-login', '/recovery', '/forgot-password'];

/** Screens that stay open when the trial/plan has ended. */
export const RESTRICTED_ALLOWED_PATHS = [
  '/restricted',
  '/market',
  '/subscription',
  '/profile',
  '/tickets',
  '/notifications',
  '/settings',
];

export function normalizePath(pathname: string): string {
  const path = (pathname || '/').split('?')[0];
  return path.length > 1 ? path.replace(/\/+$/, '') : path;
}

export function matchesPrefix(path: string, prefixes: string[]): boolean {
  return prefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

export function isPublicAuthPath(pathname: string): boolean {
  return matchesPrefix(normalizePath(pathname), PUBLIC_AUTH_PATHS);
}

export function isRestrictedAllowedPath(pathname: string): boolean {
  return matchesPrefix(normalizePath(pathname), RESTRICTED_ALLOWED_PATHS);
}

/**
 * Derive the access state from auth + server subscription status.
 * `status` is the server status ('trial' | 'active' | 'expiring' | 'expired' | 'none' | null).
 */
export function resolveAccessState(input: {
  authLoading: boolean;
  signedIn: boolean;
  resolved: boolean;
  status: string | null;
}): AccessState {
  const { authLoading, signedIn, resolved, status } = input;
  if (authLoading) return 'loading';
  if (!signedIn) return 'UNAUTHENTICATED';
  if (!resolved) return 'loading';
  if (status === 'expired' || status === 'none') return 'EXPIRED_LIMITED';
  if (status === 'trial') return 'TRIAL_ACTIVE';
  // 'active', 'expiring' or an offline cache with no status yet.
  return 'PLAN_ACTIVE';
}

export const SUBSCRIPTION_REQUIRED_MESSAGE =
  'برای دسترسی به این بخش نیاز به خرید یا تمدید اشتراک دارید';
