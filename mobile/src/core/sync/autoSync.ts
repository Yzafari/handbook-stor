import { AppState } from 'react-native';
import type { AppStateStatus } from 'react-native';
import * as Network from 'expo-network';
import { runSync } from './transport';

// Sync poll interval for the foreground. Raised from 60s to 5min to cut idle
// traffic; dirty check in transport skips push when outbox is empty.
const FOREGROUND_SYNC_INTERVAL_MS = 300_000;

/**
 * Start a low-frequency foreground sync for the authenticated account.
 * Call the returned cleanup function on logout or when the account changes.
 * The outbox remains durable if the device is offline or the app is closed.
 */
export function startAutoSync(userId: string) {
  let active = AppState.currentState !== 'background' && AppState.currentState !== 'inactive';
  let online = false;
  let running = false;
  const sync = async () => {
    if (!active || !online || running) return;
    running = true;
    try {
      await runSync(userId);
    } catch {
      // Background sync errors (including 401 after session expiry) must stay
      // inside this loop and never become an uncaught promise rejection.
    } finally {
      running = false;
    }
  };
  const refreshNetwork = async () => {
    const state = await Network.getNetworkStateAsync().catch(() => null);
    online = state?.isConnected === true && state.isInternetReachable !== false;
    if (online) await sync();
  };
  const appSubscription = AppState.addEventListener('change', (state: AppStateStatus) => {
    active = state === 'active';
    if (active) void refreshNetwork();
  });
  const networkSubscription = Network.addNetworkStateListener(state => {
    online = state.isConnected === true && state.isInternetReachable !== false;
    if (online && active) void sync();
  });
  const interval = setInterval(() => { void sync(); }, FOREGROUND_SYNC_INTERVAL_MS);
  void refreshNetwork();
  return () => { clearInterval(interval); appSubscription.remove(); networkSubscription.remove(); };
}
