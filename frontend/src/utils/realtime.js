import { getAccessToken, refreshAccessToken } from './api.js';

let socket = null;
let reconnectTimer = null;
let reconnectAttempt = 0;
let currentToken = null;
const subscribers = new Set();
const subscribedRooms = new Set();
let wasConnectedBefore = false;

function wsUrl(token) {
  const explicit = import.meta.env?.VITE_WS_URL;
  if (explicit) return `${explicit.replace(/\/+$/, '')}?token=${encodeURIComponent(token)}`;
  const base = (import.meta.env?.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');
  let origin;
  try {
    if (/^https?:\/\//i.test(base)) {
      const u = new URL(base);
      origin = `${u.protocol === 'https:' ? 'wss:' : 'ws:'}//${u.host}`;
    } else {
      origin = `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`;
    }
  } catch {
    origin = `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`;
  }
  return `${origin}/ws?token=${encodeURIComponent(token)}`;
}

function notifySubscribers(event, payload, raw) {
  for (const cb of subscribers) {
    try { cb(event, payload || {}, raw); } catch { /* ignore */ }
  }
}

export function connectRealtime(token) {
  if (!token) return;
  if (socket && socket.readyState <= 1 && currentToken === token) return;
  currentToken = token;
  teardownSocket();
  const url = wsUrl(token);
  try {
    socket = new WebSocket(url);
  } catch {
    scheduleReconnect();
    return;
  }
  socket.onopen = () => {
    // Resubscribe all rooms on (re)connect.
    for (const room of subscribedRooms) {
      try { socket.send(JSON.stringify({ type: 'subscribe', room })); } catch { /* ignore */ }
    }
    if (wasConnectedBefore) {
      notifySubscribers('realtime.reconnected', {}, null);
    }
    wasConnectedBefore = true;
    reconnectAttempt = 0;
  };
  socket.onmessage = (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    if (msg?.type !== 'event') return;
    notifySubscribers(msg.event, msg.payload || {}, msg);
  };
  socket.onclose = (ev) => {
    socket = null;
    // 4401: the access token was rejected. Refresh it once, then reconnect.
    if (ev?.code === 4401 && currentToken) {
      refreshAccessToken()
        .then((token) => { if (currentToken) connectRealtime(token); })
        .catch(() => { scheduleReconnect(); });
      return;
    }
    scheduleReconnect();
  };
  socket.onerror = () => {
    try { socket?.close(); } catch { /* ignore */ }
  };
}

export function disconnectRealtime() {
  currentToken = null;
  subscribedRooms.clear();
  wasConnectedBefore = false;
  teardownSocket();
  if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
}

function teardownSocket() {
  if (socket) {
    try { socket.onclose = null; socket.close(); } catch { /* ignore */ }
    socket = null;
  }
}

function scheduleReconnect() {
  if (!currentToken) return;
  if (reconnectTimer) return;
  const delay = Math.min(30000, 1000 * (2 ** Math.min(reconnectAttempt, 5)));
  reconnectAttempt += 1;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    const latestToken = getAccessToken() || currentToken;
    if (latestToken) connectRealtime(latestToken);
  }, delay);
}

export function subscribeRealtime(callback) {
  subscribers.add(callback);
  return () => subscribers.delete(callback);
}

export function subscribeRoom(room) {
  if (typeof room !== 'string' || !room) return;
  subscribedRooms.add(room);
  if (socket && socket.readyState === 1) {
    try { socket.send(JSON.stringify({ type: 'subscribe', room })); } catch { /* ignore */ }
  }
}

export function unsubscribeRoom(room) {
  subscribedRooms.delete(room);
  if (socket && socket.readyState === 1) {
    try { socket.send(JSON.stringify({ type: 'unsubscribe', room })); } catch { /* ignore */ }
  }
}
