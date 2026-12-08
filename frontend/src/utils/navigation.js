// Single source of truth for "where should the user land after signing in".
//
// ProtectedRoute, PlanCards and PaymentResult all put the intended destination
// in `location.state.from`, but they have historically written two different
// shapes: a full location pathname+search string and a plain pathname string.
// Normalizing here means Login never loses the checkout link again, and any
// future caller only has to remember one shape.
const DEFAULT_PATH = '/dashboard';

/**
 * @param {unknown} from  `location.state.from` (string path or location-like object)
 * @param {string} [fallback]  path used when `from` is missing or unusable
 * @returns {string} an internal, same-origin path safe to hand to `navigate()`
 */
export function resolveReturnPath(from, fallback = DEFAULT_PATH) {
  const raw =
    typeof from === 'string'
      ? from
      : from && typeof from === 'object'
        ? `${from.pathname || ''}${from.search || ''}${from.hash || ''}`
        : '';

  const candidate = typeof raw === 'string' ? raw.trim() : '';

  // Only same-origin absolute paths are accepted: "//evil.example" and
  // "https://evil.example" would otherwise turn the login screen into an open
  // redirect. Landing back on /login would loop, so it is rejected too.
  const isInternal = candidate.startsWith('/') && !candidate.startsWith('//');
  const isLoginLoop = candidate === '/login' || candidate.startsWith('/login?') || candidate.startsWith('/login#');

  if (!isInternal || isLoginLoop) {
    return fallback || DEFAULT_PATH;
  }

  return candidate;
}

export default resolveReturnPath;
