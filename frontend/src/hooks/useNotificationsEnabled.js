import { useEffect, useState } from 'react';
import {
  getNotificationsEnabled,
  setNotificationsEnabled as persistNotificationsEnabled,
  NOTIFICATIONS_PREF_EVENT,
} from '../utils/notificationPrefs.js';

export function useNotificationsEnabled() {
  const [enabled, setEnabled] = useState(getNotificationsEnabled);

  useEffect(() => {
    const sync = () => setEnabled(getNotificationsEnabled());
    window.addEventListener(NOTIFICATIONS_PREF_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(NOTIFICATIONS_PREF_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const update = (value) => {
    setEnabled(Boolean(value));
    persistNotificationsEnabled(Boolean(value));
  };

  return [enabled, update];
}

export default useNotificationsEnabled;
