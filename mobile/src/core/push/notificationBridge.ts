import { Platform, AppState } from 'react-native';
import { subscribeRealtime } from '../realtime';
import {
  listPendingLogins,
  getPendingLoginStatus,
  type PendingLoginSummary,
  type PendingLoginStatusValue,
} from '../network/deviceAuth';
import {
  subscribePushPendingLoginIds,
  getInitialPendingLoginIdFromPush,
} from './pushNotifications';
import {
  PENDING_POLL_INTERVAL_MS,
  PENDING_POLL_MAX_BACKOFF_MS,
  STATUS_POLL_INTERVAL_MS,
  STATUS_POLL_MAX_BACKOFF_MS,
  computeNextDelay,
  createPendingDeduper,
} from './pollingPolicy';

/**
 * Shared pending-login transport.
 *
 * Native: push notifications (lazy-loaded, never touched on web).
 * Web: foreground polling of GET /auth/pending-logins, paused when the tab is
 * hidden/unfocused, with exponential backoff while idle. The existing
 * WebSocket realtime channel only hints an immediate refresh; polling remains
 * the source of truth so the flow works with or without WebSocket.
 */

export type PendingLoginRequest = {
  pendingLoginId: string;
  deviceName: string | null;
  deviceType: string | null;
  platform: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string | null;
  expiresAt: string | null;
  source: 'push' | 'poll' | 'realtime' | 'cold-start';
};

export type PendingLoginStatusUpdate = {
  pendingLoginId: string;
  status: PendingLoginStatusValue;
  expiresAt: string | null;
  deviceName?: string | null;
  platform?: string | null;
  ipAddress?: string | null;
  error?: string;
  terminal?: boolean;
};

type RequestListener = (request: PendingLoginRequest) => void;
type StatusListener = (update: PendingLoginStatusUpdate) => void;

type StatusWatcher = {
  id: string;
  callback: StatusListener;
  stopped: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  idleRounds: number;
  lastStatus: string | null;
  expiresAtMs: number | null;
  hardStopAt: number;
};

const TERMINAL_STATUSES = new Set(['APPROVED', 'REJECTED', 'EXPIRED', 'CONSUMED', 'UNKNOWN']);

const requestListeners = new Set<RequestListener>();
const statusWatchers = new Set<StatusWatcher>();
const dedupe = createPendingDeduper();

let bridgeEnabled = true;
let lifecycleBound = false;
let nativeAppStateSub: any = null;

let webPollStarted = false;
let webPollInFlight = false;
let requestTimer: ReturnType<typeof setTimeout> | null = null;
let idleRounds = 0;
let realtimeUnsub: (() => void) | null = null;

let nativePushUnsub: (() => void) | null = null;
let nativeColdStartChecked = false;

function isWeb(): boolean {
  return Platform.OS === 'web';
}

function isAppActive(): boolean {
  if (isWeb()) {
    try {
      if (typeof document === 'undefined') return true;
      if (document.visibilityState === 'hidden') return false;
      if (typeof document.hasFocus === 'function' && !document.hasFocus()) return false;
      return true;
    } catch {
      return true;
    }
  }
  return AppState.currentState === 'active';
}

function emitRequest(request: PendingLoginRequest): void {
  for (const listener of Array.from(requestListeners)) {
    try { listener(request); } catch { /* listener errors must not stop polling */ }
  }
}

function normalizeRequest(item: PendingLoginSummary, source: PendingLoginRequest['source']): PendingLoginRequest {
  return {
    pendingLoginId: item.pendingLoginId,
    deviceName: item.deviceName ?? null,
    deviceType: item.deviceType ?? null,
    platform: item.platform ?? null,
    ipAddress: item.ipAddress ?? null,
    userAgent: item.userAgent ?? null,
    createdAt: item.createdAt ?? null,
    expiresAt: item.expiresAt ?? null,
    source,
  };
}

function mapPushPayload(data: Record<string, any>, source: PendingLoginRequest['source']): PendingLoginRequest | null {
  const pendingLoginId = data?.pendingLoginId || data?.pending_login_id;
  if (!pendingLoginId) return null;
  return {
    pendingLoginId: String(pendingLoginId),
    deviceName: data?.deviceName || data?.device_name || data?.model || null,
    deviceType: data?.deviceType || data?.device_type || data?.platform || null,
    platform: data?.platform || null,
    ipAddress: data?.ipAddress || data?.ip_address || null,
    userAgent: data?.userAgent || data?.user_agent || null,
    createdAt: data?.createdAt || data?.created_at || null,
    expiresAt: data?.expiresAt || data?.expires_at || null,
    source,
  };
}

function handleLifecycleChange(): void {
  if (isAppActive()) {
    idleRounds = 0;
    if (isWeb() && webPollStarted && requestListeners.size > 0) {
      if (requestTimer) {
        clearTimeout(requestTimer);
        requestTimer = null;
      }
      void pollWebOnce();
    }
    for (const watcher of Array.from(statusWatchers)) {
      if (watcher.timer) {
        clearTimeout(watcher.timer);
        watcher.timer = null;
      }
      void pollStatusWatcher(watcher);
    }
  } else {
    if (requestTimer) {
      clearTimeout(requestTimer);
      requestTimer = null;
    }
    for (const watcher of Array.from(statusWatchers)) {
      if (watcher.timer) {
        clearTimeout(watcher.timer);
        watcher.timer = null;
      }
    }
  }
}

function bindLifecycle(): void {
  if (lifecycleBound) return;
  lifecycleBound = true;
  if (isWeb()) {
    try {
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', handleLifecycleChange);
      if (typeof window !== 'undefined') {
        window.addEventListener('focus', handleLifecycleChange);
        window.addEventListener('blur', handleLifecycleChange);
      }
    } catch { /* ignore */ }
  } else {
    try {
      nativeAppStateSub = AppState.addEventListener('change', handleLifecycleChange);
    } catch { /* ignore */ }
  }
}

function unbindLifecycle(): void {
  if (!lifecycleBound) return;
  lifecycleBound = false;
  if (isWeb()) {
    try {
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', handleLifecycleChange);
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', handleLifecycleChange);
        window.removeEventListener('blur', handleLifecycleChange);
      }
    } catch { /* ignore */ }
  } else if (nativeAppStateSub) {
    try { nativeAppStateSub.remove?.(); } catch { /* ignore */ }
    nativeAppStateSub = null;
  }
}

function refreshLifecycleBinding(): void {
  if (requestListeners.size > 0 || statusWatchers.size > 0) bindLifecycle();
  else unbindLifecycle();
}

function scheduleWebPoll(): void {
  if (requestTimer) {
    clearTimeout(requestTimer);
    requestTimer = null;
  }
  if (!webPollStarted || !bridgeEnabled || requestListeners.size === 0 || !isAppActive()) return;
  const delay = computeNextDelay(PENDING_POLL_INTERVAL_MS, PENDING_POLL_MAX_BACKOFF_MS, idleRounds);
  requestTimer = setTimeout(() => {
    requestTimer = null;
    void pollWebOnce();
  }, delay);
}

async function pollWebOnce(): Promise<void> {
  if (!webPollStarted || !bridgeEnabled || requestListeners.size === 0) return;
  if (webPollInFlight) return;
  webPollInFlight = true;
  try {
    if (!isAppActive()) return;
    const items = await listPendingLogins();
    if (!webPollStarted || !bridgeEnabled) return;
    let notified = 0;
    for (const item of items) {
      if (!item?.pendingLoginId) continue;
      if (!dedupe.shouldNotify(item.pendingLoginId)) continue;
      notified += 1;
      emitRequest(normalizeRequest(item, 'poll'));
    }
    idleRounds = notified > 0 ? 0 : Math.min(idleRounds + 1, 5);
  } catch {
    // Network/auth errors back off; the next poll retries. No tight loop.
    idleRounds = Math.min(idleRounds + 1, 5);
  } finally {
    webPollInFlight = false;
    scheduleWebPoll();
  }
}

function startWebRequestPoll(): void {
  // Discovery polling only runs while at least one subscriber is registered
  // (authenticated web users); it pauses when the tab is hidden (isAppActive).
  if (!isWeb() || webPollStarted) return;
  webPollStarted = true;
  idleRounds = 0;
  bindLifecycle();
  if (!realtimeUnsub) {
    try {
      realtimeUnsub = subscribeRealtime((event: string, payload: any) => {
        if (!String(event || '').startsWith('pending-login:')) return;
        if (event === 'pending-login:created' && payload?.pending_login_id) {
          const request = mapPushPayload({ ...payload, pendingLoginId: payload.pending_login_id }, 'realtime');
          if (request && dedupe.shouldNotify(request.pendingLoginId)) emitRequest(request);
        }
        // Refresh both lists and status watchers immediately on any event.
        idleRounds = 0;
        void pollWebOnce();
        for (const watcher of Array.from(statusWatchers)) {
          if (watcher.timer) {
            clearTimeout(watcher.timer);
            watcher.timer = null;
          }
          void pollStatusWatcher(watcher);
        }
      });
    } catch {
      realtimeUnsub = null;
    }
  }
  void pollWebOnce();
}

function stopWebRequestPoll(): void {
  webPollStarted = false;
  if (requestTimer) {
    clearTimeout(requestTimer);
    requestTimer = null;
  }
  if (realtimeUnsub) {
    try { realtimeUnsub(); } catch { /* ignore */ }
    realtimeUnsub = null;
  }
  refreshLifecycleBinding();
}

function startNativePush(): void {
  if (isWeb() || nativePushUnsub) return;
  bindLifecycle();
  nativePushUnsub = subscribePushPendingLoginIds((pendingLoginId, data) => {
    if (!dedupe.shouldNotify(pendingLoginId)) return;
    const request = mapPushPayload({ ...data, pendingLoginId }, 'push');
    if (request) emitRequest(request);
  });
  if (!nativeColdStartChecked) {
    nativeColdStartChecked = true;
    void getInitialPendingLoginIdFromPush()
      .then((pendingLoginId) => {
        if (!pendingLoginId || requestListeners.size === 0) return;
        if (!dedupe.shouldNotify(pendingLoginId)) return;
        const request = mapPushPayload({ pendingLoginId }, 'cold-start');
        if (request) emitRequest(request);
      })
      .catch(() => {});
  }
}

function stopNativePush(): void {
  if (nativePushUnsub) {
    try { nativePushUnsub(); } catch { /* ignore */ }
    nativePushUnsub = null;
  }
  refreshLifecycleBinding();
}

export function startPendingLoginBridge(): void {
  bridgeEnabled = true;
  if (requestListeners.size > 0) {
    if (isWeb()) startWebRequestPoll();
    else startNativePush();
  }
  for (const watcher of Array.from(statusWatchers)) {
    if (!watcher.stopped && !watcher.timer) void pollStatusWatcher(watcher);
  }
  refreshLifecycleBinding();
}

/** Stop every timer/listener and forget dedup state. Call on logout. */
export function stopPendingLoginBridge(): void {
  bridgeEnabled = false;
  stopWebRequestPoll();
  stopNativePush();
  for (const watcher of Array.from(statusWatchers)) stopStatusWatcher(watcher);
  statusWatchers.clear();
  requestListeners.clear();
  dedupe.clear();
  idleRounds = 0;
  unbindLifecycle();
}

export function resetPendingLoginDeduper(pendingLoginId?: string): void {
  dedupe.forget(pendingLoginId);
}

export function subscribeToPendingLoginRequests(callback: RequestListener): () => void {
  if (typeof callback !== 'function') return () => {};
  bridgeEnabled = true;
  requestListeners.add(callback);
  if (isWeb()) startWebRequestPoll();
  else startNativePush();
  return () => {
    requestListeners.delete(callback);
    if (requestListeners.size === 0) {
      if (isWeb()) stopWebRequestPoll();
      else stopNativePush();
    }
    refreshLifecycleBinding();
  };
}

function stopStatusWatcher(watcher: StatusWatcher): void {
  watcher.stopped = true;
  if (watcher.timer) {
    clearTimeout(watcher.timer);
    watcher.timer = null;
  }
  statusWatchers.delete(watcher);
  refreshLifecycleBinding();
}

function scheduleStatusPoll(watcher: StatusWatcher): void {
  if (watcher.stopped || watcher.timer) return;
  if (!bridgeEnabled || !isAppActive()) return;
  const delay = computeNextDelay(STATUS_POLL_INTERVAL_MS, STATUS_POLL_MAX_BACKOFF_MS, watcher.idleRounds);
  watcher.timer = setTimeout(() => {
    watcher.timer = null;
    void pollStatusWatcher(watcher);
  }, delay);
}

async function pollStatusWatcher(watcher: StatusWatcher): Promise<void> {
  if (watcher.stopped || !bridgeEnabled) return;
  if (!isAppActive()) return;
  try {
    const summary = await getPendingLoginStatus(watcher.id);
    if (watcher.stopped) return;
    if (watcher.expiresAtMs == null && summary.expiresAt) {
      const parsed = new Date(summary.expiresAt).getTime();
      if (Number.isFinite(parsed)) watcher.expiresAtMs = parsed;
    }
    let status = summary.status;
    if (status === 'PENDING' && watcher.expiresAtMs != null && Date.now() >= watcher.expiresAtMs) {
      status = 'EXPIRED';
    }
    if (status !== watcher.lastStatus) {
      watcher.lastStatus = status;
      watcher.callback({
        pendingLoginId: watcher.id,
        status,
        expiresAt: summary.expiresAt ?? null,
        deviceName: summary.deviceName ?? null,
        platform: summary.platform ?? null,
        ipAddress: summary.ipAddress ?? null,
      });
    }
    if (TERMINAL_STATUSES.has(status)) {
      stopStatusWatcher(watcher);
      return;
    }
    watcher.idleRounds = 0;
    scheduleStatusPoll(watcher);
  } catch (error: any) {
    if (watcher.stopped) return;
    const httpStatus = error?.response?.status;
    const code = error?.response?.data?.error?.code;
    if (httpStatus === 404 || httpStatus === 400 || code === 'NOT_FOUND' || code === 'INVALID_PENDING_LOGIN' || code === 'VALIDATION_ERROR') {
      watcher.callback({
        pendingLoginId: watcher.id,
        status: 'UNKNOWN',
        expiresAt: null,
        error: String(code || 'NOT_FOUND'),
        terminal: true,
      });
      stopStatusWatcher(watcher);
      return;
    }
    if (Date.now() > watcher.hardStopAt) {
      watcher.callback({
        pendingLoginId: watcher.id,
        status: 'UNKNOWN',
        expiresAt: null,
        error: 'TIMEOUT',
        terminal: true,
      });
      stopStatusWatcher(watcher);
      return;
    }
    watcher.idleRounds = Math.min(watcher.idleRounds + 1, 5);
    scheduleStatusPoll(watcher);
  }
}

export function subscribeToPendingLoginStatus(
  pendingLoginId: string,
  callback: StatusListener,
  options: { expiresAt?: string | null; maxDurationMs?: number } = {},
): () => void {
  const id = String(pendingLoginId || '').trim();
  if (!id || typeof callback !== 'function') return () => {};
  bridgeEnabled = true;
  const parsedExpiry = options.expiresAt ? new Date(options.expiresAt).getTime() : NaN;
  const watcher: StatusWatcher = {
    id,
    callback,
    stopped: false,
    timer: null,
    idleRounds: 0,
    lastStatus: null,
    expiresAtMs: Number.isFinite(parsedExpiry) ? parsedExpiry : null,
    hardStopAt: Date.now() + (options.maxDurationMs ?? 15 * 60 * 1000),
  };
  statusWatchers.add(watcher);
  bindLifecycle();
  void pollStatusWatcher(watcher);
  return () => stopStatusWatcher(watcher);
}
