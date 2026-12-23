import { Platform } from 'react-native';
import { getSecureItem, setSecureItem, deleteSecureItem } from './secureStorage';

const REFRESH_TOKEN_KEY = 'handbook.refresh-token.v1';
const USER_CACHE_KEY = 'handbook_user_v1';

const isWeb = Platform.OS === 'web';

// Web fallback is for development testing only; web storage is not secure
// storage. Production web builds refuse to persist auth data in browser
// storage rather than silently weakening the guarantee.
function assertWebPersistenceAllowed(): void {
  if (!__DEV__) {
    throw new Error(
      'Secure token storage is not available on web in production builds. Refusing to store auth data in browser storage.',
    );
  }
}

async function getItem(key: string): Promise<string | null> {
  if (isWeb) {
    assertWebPersistenceAllowed();
    return getSecureItem(key);
  }
  return getSecureItem(key);
}

async function setItem(key: string, value: string): Promise<void> {
  if (isWeb) assertWebPersistenceAllowed();
  await setSecureItem(key, value);
}

async function deleteItem(key: string): Promise<void> {
  // Deleting is always safe, including on production web cleanup/logout.
  await deleteSecureItem(key);
}

export async function saveRefreshToken(token: string): Promise<void> {
  await setItem(REFRESH_TOKEN_KEY, token);
}

export async function readRefreshToken(): Promise<string | null> {
  return getItem(REFRESH_TOKEN_KEY);
}

export async function clearRefreshToken(): Promise<void> {
  await deleteItem(REFRESH_TOKEN_KEY);
}

export type CachedUser = {
  id: string;
  email: string | null;
  phoneNumber: string | null;
  name: string;
  role: 'USER' | 'ADMIN' | 'SUPER_ADMIN';
  jobRole: string | null;
  province: string | null;
  avatarUrl?: string | null;
};

export async function saveCachedUser(user: CachedUser): Promise<void> {
  await setItem(USER_CACHE_KEY, JSON.stringify(user));
}

export async function readCachedUser(): Promise<CachedUser | null> {
  const raw = await getItem(USER_CACHE_KEY);
  if (!raw) return null;
  try {
    const user = JSON.parse(raw);
    // Older builds cached users without a phone number; they still restore.
    if (typeof user.id !== 'string' || typeof user.name !== 'string') return null;
    return {
      ...user,
      email: typeof user.email === 'string' ? user.email : null,
      phoneNumber: typeof user.phoneNumber === 'string' ? user.phoneNumber : null,
      jobRole: typeof user.jobRole === 'string' ? user.jobRole : null,
      province: typeof user.province === 'string' ? user.province : null,
      avatarUrl: typeof user.avatarUrl === 'string' ? user.avatarUrl : null,
    };
  } catch { return null; }
}

export async function clearCachedUser(): Promise<void> {
  await deleteItem(USER_CACHE_KEY);
}
