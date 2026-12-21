/** Pure helpers for the profile and settings screen. No React Native imports. */

export type Role = string | null | undefined;

/** Connection diagnostics belong to the admin and super-admin roles only. */
export function isAdminRole(role: Role): boolean {
  const value = String(role ?? '').trim().toUpperCase();
  return value === 'ADMIN' || value === 'SUPER_ADMIN';
}

export function canUseConnectionTest(user: { role?: Role } | null | undefined): boolean {
  if (!user) return false;
  return isAdminRole(user.role);
}

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/** Converts Persian and Arabic digits to English digits. */
export function toEnglishDigits(value: string): string {
  return String(value ?? '').replace(/[۰-۹٠-٩]/g, ch => {
    const fa = FA_DIGITS.indexOf(ch);
    if (fa >= 0) return String(fa);
    return String(AR_DIGITS.indexOf(ch));
  });
}

/** Removes spaces and dashes and converts digits, matching the server check. */
export function normalizeContactPhone(value: string): string {
  return toEnglishDigits(value).trim().replace(/[\s-]/g, '');
}

/** An empty contact phone is valid; a set one must match the API schema. */
export function isValidContactPhone(value: string): boolean {
  const normalized = normalizeContactPhone(value);
  if (!normalized) return true;
  return /^\+?[0-9]{7,15}$/.test(normalized);
}

/** Turns a relative `/uploads/...` avatar path into a full URL for the device. */
export function resolveAvatarUrl(avatarUrl: string | null | undefined, apiBaseUrl: string): string | null {
  if (!avatarUrl) return null;
  if (/^(https?:|data:|file:)/i.test(avatarUrl)) return avatarUrl;
  const origin = String(apiBaseUrl || '')
    .replace(/\/api\/v\d+\/?$/i, '')
    .replace(/\/+$/, '');
  if (!origin) return avatarUrl;
  return `${origin}${avatarUrl.startsWith('/') ? '' : '/'}${avatarUrl}`;
}
