import { WebSocketServer } from 'ws';
import { verifyAccessToken } from '../utils/jwt.util.js';
import prisma from '../config/database.js';
import logger from '../utils/logger.util.js';

// In-memory registry. Single-process only; for multi-instance use Redis pub/sub later.
const connectionsByUser = new Map(); // userId -> Set<WebSocket>
const rooms = new Map(); // room -> Set<WebSocket>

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

export function attachRealtime(server) {
  wss = new WebSocketServer({ server, path: '/ws' });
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
        // Room naming convention: 'project:<id>' or 'user:<id>' (self only).
        if (msg.room.startsWith('project:')) {
          const projectId = msg.room.slice('project:'.length);
          // Authorization: only active project members may receive project events.
          try {
            const membership = await prisma.projectMember.findFirst({
              where: { projectId, userId, status: 'ACTIVE', project: { archivedAt: null } },
              select: { id: true },
            });
            if (!membership) {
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

export function publishToUser(userId, event, payload = {}) {
  return publish(event, payload, { userIds: [userId] });
}

export function publishToRoom(room, event, payload = {}) {
  return publish(event, payload, { rooms: [room] });
}

export function getRealtimeStats() {
  return {
    users: connectionsByUser.size,
    connections: [...connectionsByUser.values()].reduce((a, s) => a + s.size, 0),
    rooms: rooms.size,
  };
}
