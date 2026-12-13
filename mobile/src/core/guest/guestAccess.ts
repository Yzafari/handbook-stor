import AsyncStorage from '@react-native-async-storage/async-storage';

// A guest can use every screen for 7 days after the first launch. After that,
// only the software market stays open until the guest signs in.
export const GUEST_ACCESS_DAYS = 7;
export const GUEST_FIRST_LAUNCH_KEY = 'handbook.guest.firstLaunch.v1';

const DAY_MS = 24 * 60 * 60 * 1000;

export type GuestAccessStatus = {
  firstLaunchAt: string | null;
  expiresAt: string | null;
  daysLeft: number;
  expired: boolean;
};

/** Pure day-count logic, so the guard does not depend on the clock at import. */
export function computeGuestStatus(firstLaunchAt: string | null, now = Date.now()): GuestAccessStatus {
  const startedMs = firstLaunchAt ? Date.parse(firstLaunchAt) : Number.NaN;
  if (!firstLaunchAt || !Number.isFinite(startedMs)) {
    return { firstLaunchAt: null, expiresAt: null, daysLeft: GUEST_ACCESS_DAYS, expired: false };
  }

  const expiresAtMs = startedMs + GUEST_ACCESS_DAYS * DAY_MS;
  const remainingMs = expiresAtMs - now;
  return {
    firstLaunchAt,
    expiresAt: new Date(expiresAtMs).toISOString(),
    daysLeft: Math.max(0, Math.ceil(remainingMs / DAY_MS)),
    expired: remainingMs <= 0,
  };
}

/** Read the stored first-launch date without writing anything. */
export async function readGuestAccess(now = Date.now()): Promise<GuestAccessStatus> {
  const stored = await AsyncStorage.getItem(GUEST_FIRST_LAUNCH_KEY);
  return computeGuestStatus(stored, now);
}

/** Store the first launch once, then return the current guest window. */
export async function ensureGuestFirstLaunch(now = Date.now()): Promise<GuestAccessStatus> {
  const stored = await AsyncStorage.getItem(GUEST_FIRST_LAUNCH_KEY);
  if (stored) return computeGuestStatus(stored, now);

  const firstLaunchAt = new Date(now).toISOString();
  await AsyncStorage.setItem(GUEST_FIRST_LAUNCH_KEY, firstLaunchAt);
  return computeGuestStatus(firstLaunchAt, now);
}
