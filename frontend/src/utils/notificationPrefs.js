// Local notification switch, matching the mobile app setting. It lives in
// localStorage so it survives page reloads and stays per device/browser.
const KEY = 'gridhand.notificationsEnabled';
const EVENT = 'gridhand:notifications-pref';

export function getNotificationsEnabled() {
  try {
    const stored = window.localStorage.getItem(KEY);
    return stored === null ? true : stored !== 'false';
  } catch {
    return true;
  }
}

export function setNotificationsEnabled(value) {
  try {
    window.localStorage.setItem(KEY, value ? 'true' : 'false');
  } catch {
    // Storage can be blocked in private mode; keep the in-memory state only.
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENT));
}

export const NOTIFICATIONS_PREF_EVENT = EVENT;
