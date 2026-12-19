import { getAccessToken, refreshAccessToken } from './network/api';
import { runSync } from './sync/transport';

type Listener = (event: string, payload: any) => void;
const listeners = new Set<Listener>();
let socket: WebSocket | null = null;
let reconnectTimer: any = null;
let reconnectAttempt = 0;
let currentToken: string | null = null;
let currentUserId: string | null = null;
const subscribedRooms = new Set<string>();
let wasConnectedBefore = false;

function wsUrl(token: string): string {
  const explicit = process.env.EXPO_PUBLIC_WS_URL;
  if (explicit) return `${explicit.replace(/\/+$/, '')}?token=${encodeURIComponent(token)}`;
  const base = process.env.EXPO_PUBLIC_API_URL || '';
  try {
    if (/^https?:\/\//i.test(base)) {
      const u = new URL(base);
      const scheme = u.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${scheme}//${u.host}/ws?token=${encodeURIComponent(token)}`;
    }
  } catch {}
  return '';
}

export function connectRealtime(token: string, userId: string) {
  if (!token || !userId) return;
  if (socket && socket.readyState <= 1 && currentToken === token) return;
  currentToken = token;
  currentUserId = userId;
  teardown();
  const url = wsUrl(token);
  if (!url) return;
  try {
    socket = new WebSocket(url);
  } catch {
    scheduleReconnect();
    return;
  }
  socket.onopen = () => {
    reconnectAttempt = 0;
    for (const room of subscribedRooms) {
      try { socket?.send(JSON.stringify({ type: 'subscribe', room })); } catch {}
    }
    if (wasConnectedBefore && currentUserId) {
      runSync(currentUserId).catch(() => {});
    }
    wasConnectedBefore = true;
  };
  socket.onmessage = (ev: any) => {
    let msg: any;
    try { msg = JSON.parse(ev.data); } catch { return; }
    if (msg?.type !== 'event') return;
    for (const cb of listeners) { try { cb(msg.event, msg.payload || {}); } catch {} }
    if (currentUserId && /created|updated|deleted/.test(String(msg.event || ''))) {
      runSync(currentUserId).catch(() => {});
    }
  };
  socket.onclose = (ev: any) => {
    socket = null;
    // 4401 means the access token was rejected (for example after expiry).
    // Refresh it once, then reconnect with the new token.
    if (ev?.code === 4401 && currentToken) {
      refreshAccessToken()
        .then((token) => { if (currentToken && currentUserId) connectRealtime(token, currentUserId); })
        .catch(() => { scheduleReconnect(); });
      return;
    }
    scheduleReconnect();
  };
  socket.onerror = () => { try { socket?.close(); } catch {} };
}

export function disconnectRealtime() {
  currentToken = null;
  currentUserId = null;
  subscribedRooms.clear();
  wasConnectedBefore = false;
  teardown();
  if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
}

function teardown() {
  if (socket) { try { socket.onclose = null as any; socket.close(); } catch {} socket = null; }
}

function scheduleReconnect() {
  if (!currentToken) return;
  if (reconnectTimer) return;
  const delay = Math.min(30000, 1000 * (2 ** Math.min(reconnectAttempt, 5)));
  reconnectAttempt += 1;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    const latestToken = getAccessToken() || currentToken;
    if (latestToken && currentUserId) connectRealtime(latestToken, currentUserId);
  }, delay);
}

export function subscribeRealtime(cb: Listener) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function subscribeRoom(room: string) {
  if (!room) return;
  subscribedRooms.add(room);
  if (socket && socket.readyState === 1) {
    try { socket.send(JSON.stringify({ type: 'subscribe', room })); } catch {}
  }
}

export function unsubscribeRoom(room: string) {
  if (!room) return;
  subscribedRooms.delete(room);
  if (socket && socket.readyState === 1) {
    try { socket.send(JSON.stringify({ type: 'unsubscribe', room })); } catch {}
  }
}
