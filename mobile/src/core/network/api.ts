import axios from 'axios';
import type { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { readRefreshToken, saveRefreshToken, clearRefreshToken, clearCachedUser } from '../security/secureTokens';

const trimTrailingSlash = (value: string) => value.replace(/\/+$/, '');

/**
 * Accepts both `https://host/api/v1` and a bare origin such as
 * `https://host`. The API lives under `/api/v1`, and forgetting the prefix is
 * the most common misconfiguration, so add it only when the value has no path
 * of its own.
 */
function normalizeBaseUrl(value: string): string {
  const trimmed = trimTrailingSlash(value.trim());
  const withoutScheme = trimmed.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
  return withoutScheme.includes('/') ? trimmed : `${trimmed}/api/v1`;
}

/**
 * Resolves the API base URL from `EXPO_PUBLIC_API_URL` only.
 *
 * Expo inlines `EXPO_PUBLIC_*` values at build time, so one value works for
 * development and release builds. There is no local fallback: a missing value
 * fails loudly instead of silently calling a development machine that a phone
 * can never reach.
 */
export function getApiBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (!configured) {
    throw new Error(
      'خطا: آدرس سرور در تنظیمات محیطی یافت نشد (EXPO_PUBLIC_API_URL). فایل mobile/.env را از mobile/.env.example بسازید و آدرس عمومی سرور را در آن بگذارید.'
    );
  }
  return normalizeBaseUrl(configured);
}

// Resolved lazily so a missing EXPO_PUBLIC_API_URL surfaces as a single clear
// request error instead of crashing the bundle while it is being imported.
let resolvedBaseUrl: string | null = null;
const resolveBaseUrl = (): string => {
  if (!resolvedBaseUrl) resolvedBaseUrl = getApiBaseUrl();
  return resolvedBaseUrl;
};

export const api = axios.create({ timeout: 20000, headers: { Accept: 'application/json' } });
let accessToken: string | null = null;
let refreshPromise: Promise<any> | null = null;
let authExpiredHandler: (() => void) | null = null;
let subscriptionExpiredHandler: ((message?: string) => void) | null = null;

export function setAccessToken(token: string | null) { accessToken = token; }
export function getAccessToken() { return accessToken; }
export function setAuthExpiredHandler(handler: (() => void) | null) { authExpiredHandler = handler; }
export function setSubscriptionExpiredHandler(handler: ((message?: string) => void) | null) { subscriptionExpiredHandler = handler; }

function isSubscriptionExpiredError(error: AxiosError): boolean {
  if (error.response?.status !== 402) return false;
  const data = error.response.data as any;
  return (data?.error?.code || data?.code) === 'SUBSCRIPTION_EXPIRED';
}

async function refreshSession(): Promise<any> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const refreshToken = await readRefreshToken();
      if (!refreshToken) throw new Error('No refresh token');
      const response = await axios.post(`${getApiBaseUrl()}/auth/refresh`, { refreshToken }, { timeout: 20000 });
      const data = response.data?.data;
      if (!data?.accessToken || !data?.refreshToken || !data?.user) throw new Error('Invalid refresh response');
      await saveRefreshToken(data.refreshToken);
      setAccessToken(data.accessToken);
      return data;
    })().finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}

// Refresh the access token once. Used by the realtime socket to reconnect with
// a fresh token after the old one expires.
export async function refreshAccessToken(): Promise<string> {
  const session = await refreshSession();
  return session.accessToken;
}

export async function restoreSession(): Promise<any | null> {
  const existingRefreshToken = await readRefreshToken();
  if (!existingRefreshToken) { setAccessToken(null); await clearCachedUser(); return null; }
  try { return await refreshSession(); }
  catch (error: any) {
    setAccessToken(null);
    if (error?.response?.status === 401 || error?.response?.status === 403) {
      await clearRefreshToken();
      await clearCachedUser();
    }
    // Network/server errors preserve the refresh token and encrypted local user cache.
    return null;
  }
}

api.interceptors.request.use(async (request: InternalAxiosRequestConfig) => {
  if (!request.baseURL) request.baseURL = resolveBaseUrl();
  if (accessToken) request.headers.Authorization = `Bearer ${accessToken}`;
  return request;
});

api.interceptors.response.use((response: any) => response, async (error: AxiosError) => {
  // Global subscription-expired handler: the provider redirects to the shop.
  if (isSubscriptionExpiredError(error)) {
    const data = error.response?.data as any;
    subscriptionExpiredHandler?.(data?.error?.message || data?.message);
    throw error;
  }
  const request = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
  const authEndpoint = /\/auth\/(login|register|refresh|logout)(\?|$)/.test(request?.url ?? '');
  if (!request || error.response?.status !== 401 || request._retry || authEndpoint) throw error;
  request._retry = true;
  // A 401 without a stored refresh token means the session is gone. Clear
  // local auth state instead of attempting a refresh that cannot succeed.
  const storedRefreshToken = await readRefreshToken().catch(() => null);
  if (!storedRefreshToken) {
    setAccessToken(null);
    await clearRefreshToken().catch(() => {});
    await clearCachedUser().catch(() => {});
    authExpiredHandler?.();
    throw error;
  }
  try {
    const session = await refreshSession();
    request.headers.Authorization = `Bearer ${session.accessToken}`;
    return api(request);
  } catch (refreshError: any) {
    setAccessToken(null);
    if (refreshError?.response?.status === 401 || refreshError?.response?.status === 403) {
      await clearRefreshToken();
      await clearCachedUser();
      authExpiredHandler?.();
    }
    throw refreshError;
  }
});

// ---------------------------------------------------------------------------
// Support tickets & safety messages
// ---------------------------------------------------------------------------

export type SupportTicketStatus = 'open' | 'pending' | 'answered' | 'closed';

export type SupportTicket = {
  id: string;
  subject: string;
  message: string;
  category?: string;
  status: SupportTicketStatus | string;
  reply?: string | null;
  createdAt: string;
  updatedAt?: string;
};

export type CreateSupportTicketInput = {
  subject: string;
  message: string;
  category?: string;
  contactPhone?: string;
};

export type SafetyMessage = {
  id: string;
  text: string;
  recordNo: string;
  createdAt: string;
};

export type CreateSafetyMessageInput = {
  text: string;
  recordNo?: string;
};

/** Responses are wrapped as `{ data: ... }` by the backend envelope. */
function unwrap<T>(payload: any): T {
  if (payload && typeof payload === 'object' && 'data' in payload) return payload.data as T;
  return payload as T;
}

/** Fetches the signed-in user's support tickets. */
export async function getSupportTickets(): Promise<SupportTicket[]> {
  const response = await api.get('/support/tickets');
  return unwrap<SupportTicket[]>(response.data) ?? [];
}

/** Submits a new support ticket. */
export async function submitSupportTicket(input: CreateSupportTicketInput): Promise<SupportTicket> {
  const response = await api.post('/support/tickets', input);
  return unwrap<SupportTicket>(response.data);
}

/** Fetches the safety broadcast messages shown on the safety screen. */
export async function getSafetyMessages(): Promise<SafetyMessage[]> {
  const response = await api.get('/safety/messages');
  return unwrap<SafetyMessage[]>(response.data) ?? [];
}

/** Posts a new safety message to the safety feed. */
export async function submitSafetyMessage(input: CreateSafetyMessageInput): Promise<SafetyMessage> {
  const response = await api.post('/safety/messages', input);
  return unwrap<SafetyMessage>(response.data);
}
