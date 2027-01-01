import axios from 'axios';
import { api, getApiBaseUrl, restoreSession, setAccessToken } from './api';
import { clearRefreshToken, saveRefreshToken, saveCachedUser, clearCachedUser, readRefreshToken } from '../security/secureTokens';

export type AuthUser = {
  id: string;
  email: string | null;
  phoneNumber: string | null;
  name: string;
  role: 'USER' | 'ADMIN' | 'SUPER_ADMIN';
  jobRole: string | null;
  province: string | null;
  avatarUrl?: string | null;
};
export type AuthResponse = { accessToken: string; refreshToken: string; user: AuthUser };

type PhoneAuthInput = {
  phoneNumber: string;
  password: string;
  fullName?: string;
  securityQuestion?: string;
  securityAnswer?: string;
  mode?: 'auto' | 'login' | 'register';
};

/**
 * Phone number is the account identifier. The API finds the account or creates
 * it, then returns the session for that account.
 */
async function phoneAuth(input: PhoneAuthInput): Promise<AuthUser> {
  const response = await api.post('/auth/phone', input);
  const data = response.data?.data as AuthResponse | undefined;
  if (!data?.accessToken || !data?.refreshToken || !data?.user) throw new Error('پاسخ ورود از سرور معتبر نیست');
  setAccessToken(data.accessToken);
  await saveRefreshToken(data.refreshToken);
  await saveCachedUser(data.user);
  return data.user;
}

export async function login(phoneNumber: string, password: string): Promise<AuthUser> {
  return phoneAuth({ phoneNumber, password, mode: 'auto' });
}

export type RegisterInput = {
  fullName: string;
  phoneNumber: string;
  password: string;
  securityQuestion: string;
  securityAnswer: string;
};

/** Creates the account for this phone number and signs it in. */
export async function register(input: RegisterInput): Promise<AuthUser> {
  return phoneAuth({ ...input, mode: 'register' });
}

export async function restoreAuthenticatedUser(): Promise<AuthUser | null> {
  const data = await restoreSession();
  return data?.user ?? null;
}

export async function logout(): Promise<void> {
  try {
    const refreshToken = await readRefreshToken();
    if (refreshToken) {
      // Best effort: a 401 or network error from the server must not block
      // clearing the local session below.
      try {
        await axios.post(`${getApiBaseUrl()}/auth/logout`, { refreshToken }, { timeout: 20000 });
      } catch { /* ignore server logout failures */ }
    }
    const deviceId = await (await import('../security/deviceKeys')).getDeviceId();
    if (deviceId) {
      try { await api.post('/devices/push-token', { deviceId, token: null }); } catch {}
      try { await api.delete(`/devices/${deviceId}`); } catch {}
      try { await (await import('../security/deviceKeys')).clearDeviceKeys(); } catch {}
    }
  } catch {
    // Server and device cleanup are best effort; local cleanup always runs.
  } finally {
    setAccessToken(null);
    await clearRefreshToken();
    await clearCachedUser();
  }
}
