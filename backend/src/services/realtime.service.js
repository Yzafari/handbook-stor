import { WebSocketServer } from 'ws';
import { createClient } from 'redis';
import { randomUUID } from 'node:crypto';
import { verifyAccessToken } from '../utils/jwt.util.js';
import prisma from '../config/database.js';
import logger from '../utils/logger.util.js';

// Local socket registry. Each backend instance keeps its own sockets and rooms.
// Events are mirrored to other instances through Redis pub/sub; each instance
// delivers a mirrored event only to its own local sockets.
const connectionsByUser = new Map(); // userId -> Set<WebSocket>
const rooms = new Map(); // room -> Set<WebSocket>

const REALTIME_INSTANCE_ID = randomUUID();
const PUBSUB_CHANNEL = process.env.REALTIME_PUBSUB_CHANNEL || 'handbook:realtime:events';
let publisherClient = null;
let subscriberClient = null;
let pubsubStarted = false;

let wss = null;

function safeSend(socket, data) {
  try {
    if (socket.readyState === 1) socket.send(JSON.stringify(data));
  } catch (err) {
    logger.warn('realtime send failed', { message: err?.message });
  }
}

async function authenticateFromRequest(request) {
  try {
    const url = new URL(request.url, 'http://localhost');
    const token = url.searchParams.get('token');
    if (!token) return null;
    const decoded = verifyAccessToken(token);
    if (typeof decoded.sub !== 'string' || !decoded.sub) return null;
    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
      select: { id: true, isActive: true, tokenVersion: true },
    });
    if (!user || !user.isActive) return null;
    if (Number(decoded.tokenVersion ?? 0) !== Number(user.tokenVersion ?? 0)) return null;
    return user.id;
  } catch {
    return null;
  }
}

function getAllowedOrigins() {
  return String(process.env.CORS_ORIGINS || process.env.APP_BASE_URL || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

// Browsers send an Origin header on WebSocket handshakes; native mobile clients
// usually do not. Reject browser origins that are not in the CORS allowlist.
function isOriginAllowed(origin) {
  if (!origin) return true;
  const allowed = getAllowedOrigins();
  if (allowed.includes(origin)) return true;
  if (process.env.NODE_ENV === 'production') return false;
  // Development: allow loopback dev servers (Vite, Expo web) on any port.
  try {
    const { hostname } = new URL(origin);
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
  } catch {
    return allowed.length === 0;
  }
}

function pubsubEnabled() {
  return Boolean(
    process.env.REDIS_URL &&
      process.env.NODE_ENV !== 'test' &&
      process.env.REALTIME_PUBSUB !== 'off'
  );
}

function createPubSubClient(label) {
  const client = createClient({
    url: process.env.REDIS_URL,
    disableOfflineQueue: true,
    socket: {
      connectTimeout: 2000,
      // Keep retrying with capped exponential backoff plus jitter;
      // connect() resolves once Redis is up and subscribe runs after that.
      reconnectStrategy: (retries) => {
        const base = Math.min(200 * 2 ** Math.min(retries, 5), 5000);
        const jitter = Math.floor(Math.random() * Math.max(1, base * 0.2));
        return base + jitter;
      },
    },
  });
  let lastErrorLogAt = 0;
  const ERROR_LOG_INTERVAL_MS = 60 * 1000;
  client.on('error', (error) => {
    const now = Date.now();
    if (now - lastErrorLogAt < ERROR_LOG_INTERVAL_MS) return;
    lastErrorLogAt = now;
    logger.warn(`Realtime Redis ${label} error`, {
      message: error?.message || String(error),
      code: error?.code,
    });
  });
  return client;
}

function startPubSub() {
  if (!pubsubEnabled() || pubsubStarted) return;
  pubsubStarted = true;

  if (!publisherClient) {
    const client = createPubSubClient('publisher');
    publisherClient = client;
    client.on('end', () => {
      if (publisherClient === client) publisherClient = null;
    });
    client.connect().catch((error) => {
      logger.warn('Realtime Redis publisher unavailable; local delivery only', {
        message: error?.message || String(error),
      });
      if (publisherClient === client) publisherClient = null;
      try { client.destroy?.(); } catch { /* ignore */ }
    });
  }

  if (!subscriberClient) {
    const client = createPubSubClient('subscriber');
    subscriberClient = client;
    client.on('end', () => {
      if (subscriberClient === client) {
        subscriberClient = null;
        pubsubStarted = false;
      }
    });
    client
      .connect()
      .then(() => client.subscribe(PUBSUB_CHANNEL, (raw) => handlePubSubMessage(raw)))
      .then(() => logger.info('Realtime Redis pub/sub subscribed', { channel: PUBSUB_CHANNEL }))
      .catch((error) => {
        logger.warn('Realtime Redis subscriber unavailable; local delivery only', {
          message: error?.message || String(error),
        });
        if (subscriberClient === client) {
          subscriberClient = null;
          pubsubStarted = false;
        }
        try { client.destroy?.(); } catch { /* ignore */ }
      });
  }
}

export async function closeRealtimePubSub() {
  pubsubStarted = false;
  const clients = [subscriberClient, publisherClient].filter(Boolean);
  subscriberClient = null;
  publisherClient = null;
  await Promise.all(
    clients.map(async (client) => {
      try {
        if (client.isOpen && typeof client.quit === 'function') await client.quit();
        else client.destroy?.();
      } catch { /* ignore */ }
    })
  );
}

function deliverLocal(event, payload = {}, targets = {}) {
  const { userIds = [], rooms: targetRooms = [] } = targets;
  const message = { type: 'event', event, payload, at: new Date().toISOString() };
  const targetsSockets = new Set();
  for (const uid of userIds) {
    const set = connectionsByUser.get(uid);
    if (set) for (const s of set) targetsSockets.add(s);
  }
  for (const room of targetRooms) {
    const set = rooms.get(room);
    if (set) for (const s of set) targetsSockets.add(s);
  }
  for (const s of targetsSockets) safeSend(s, message);
  return targetsSockets.size;
}

// Delivers an event that another backend instance published to Redis.
export function handlePubSubMessage(raw) {
  try {
    const text = typeof raw === 'string' ? raw : raw?.toString?.() ?? '';
    const message = JSON.parse(text);
    if (!message || typeof message.event !== 'string') return 0;
    if (message.origin === REALTIME_INSTANCE_ID) return 0;
    return deliverLocal(message.event, message.payload ?? {}, message.targets ?? {});
  } catch {
    return 0;
  }
}

export function attachRealtime(server) {
  wss = new WebSocketServer({
    server,
    path: '/ws',
    verifyClient: (info, callback) => {
      if (isOriginAllowed(info.origin)) return callback(true);
      return callback(false, 403, 'Origin not allowed');
    },
  });
  startPubSub();
  wss.on('close', () => { void closeRealtimePubSub(); });
  wss.on('connection', async (socket, request) => {
    const userId = await authenticateFromRequest(request);
    if (!userId) {
      socket.close(4401, 'unauthorized');
      return;
    }
    socket.userId = userId;
    socket.rooms = new Set();
    if (!connectionsByUser.has(userId)) connectionsByUser.set(userId, new Set());
    connectionsByUser.get(userId).add(socket);

    safeSend(socket, { type: 'connected', userId, at: new Date().toISOString() });

    socket.on('message', async (raw) => {
      let msg;
      try { msg = JSON.parse(raw.toString()); } catch { return; }
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'subscribe' && typeof msg.room === 'string') {
        // Room naming convention: 'project:<id>', 'public:<conversationId>' or 'user:<id>' (self only).
        if (msg.room.startsWith('project:')) {
          const projectId = msg.room.slice('project:'.length);
          // Authorization: only active project members who are also active
          // conversation members may receive project chat events.
          try {
            const project = await prisma.project.findFirst({
              where: {
                id: projectId,
                archivedAt: null,
                members: { some: { userId, status: 'ACTIVE' } },
              },
              select: { id: true, conversation: { select: { id: true } } },
            });
            if (!project) {
              safeSend(socket, { type: 'error', code: 'FORBIDDEN', room: msg.room });
              return;
            }
            if (project.conversation) {
              const conversationMember = await prisma.conversationMember.findFirst({
                where: { conversationId: project.conversation.id, userId, status: 'ACTIVE' },
                select: { id: true },
              });
              if (!conversationMember) {
                safeSend(socket, { type: 'error', code: 'FORBIDDEN', room: msg.room });
                return;
              }
            }
          } catch {
            safeSend(socket, { type: 'error', code: 'FORBIDDEN', room: msg.room });
            return;
          }
          socket.rooms.add(msg.room);
          if (!rooms.has(msg.room)) rooms.set(msg.room, new Set());
          rooms.get(msg.room).add(socket);
        } else if (msg.room.startsWith('public:')) {
          const conversationId = msg.room.slice('public:'.length);
          try {
            const conversation = await prisma.conversation.findFirst({
              where: { id: conversationId, kind: 'PUBLIC' },
              select: { id: true },
            });
            const membership = conversation
              ? await prisma.conversationMember.findFirst({
                  where: { conversationId, userId, status: 'ACTIVE' },
                  select: { id: true },
                })
              : null;
            if (!conversation || !membership) {
              safeSend(socket, { type: 'error', code: 'FORBIDDEN', room: msg.room });
              return;
            }
          } catch {
            safeSend(socket, { type: 'error', code: 'FORBIDDEN', room: msg.room });
            return;
          }
          socket.rooms.add(msg.room);
          if (!rooms.has(msg.room)) rooms.set(msg.room, new Set());
          rooms.get(msg.room).add(socket);
        } else if (msg.room === `user:${userId}`) {
          socket.rooms.add(msg.room);
          if (!rooms.has(msg.room)) rooms.set(msg.room, new Set());
          rooms.get(msg.room).add(socket);
        }
      } else if (msg.type === 'unsubscribe' && typeof msg.room === 'string') {
        socket.rooms.delete(msg.room);
        rooms.get(msg.room)?.delete(socket);
      } else if (msg.type === 'ping') {
        safeSend(socket, { type: 'pong', at: new Date().toISOString() });
      }
    });

    socket.on('close', () => {
      const set = connectionsByUser.get(userId);
      if (set) {
        set.delete(socket);
        if (set.size === 0) connectionsByUser.delete(userId);
      }
      for (const room of socket.rooms) {
        rooms.get(room)?.delete(socket);
      }
    });
  });
  logger.info('Realtime WebSocket server attached on /ws');
  return wss;
}

export function publish(event, payload = {}, targets = {}) {
  const { userIds = [], rooms: targetRooms = [] } = targets;
  // Send to local sockets immediately, then mirror the event to other instances.
  const delivered = deliverLocal(event, payload, { userIds, rooms: targetRooms });
  if (pubsubEnabled() && publisherClient?.isReady) {
    const message = JSON.stringify({
      origin: REALTIME_INSTANCE_ID,
      event,
      payload,
      targets: { userIds, rooms: targetRooms },
      at: new Date().toISOString(),
    });
    publisherClient.publish(PUBSUB_CHANNEL, message).catch((error) => {
      logger.warn('Realtime Redis publish failed', { message: error?.message || String(error) });
    });
  }
  return delivered;
}

export function publishToUser(userId, event, payload = {}) {
  return publish(event, payload, { userIds: [userId] });
}

export function publishToRoom(room, event, payload = {}) {
  return publish(event, payload, { rooms: [room] });
}

export function removeUserFromRoom(userId, room) {
  const set = connectionsByUser.get(userId);
  if (!set) return;
  const roomSockets = rooms.get(room);
  for (const socket of set) {
    socket.rooms?.delete(room);
    roomSockets?.delete(socket);
  }
}

export function getRealtimeStats() {
  return {
    users: connectionsByUser.size,
    connections: [...connectionsByUser.values()].reduce((a, s) => a + s.size, 0),
    rooms: rooms.size,
  };
}
