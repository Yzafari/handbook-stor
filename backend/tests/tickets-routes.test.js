import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { signAccessToken } from '../src/utils/jwt.util.js';

// HTTP-level check of the ticket routes. The real Express app and routers run;
// only the database and Redis are replaced by in-memory stubs.
const db = {
  users: new Map(),
  tickets: new Map(),
  messages: [],
};
let seq = 0;

function hydrate(ticket, include) {
  if (!include) return { ...ticket };
  const out = { ...ticket };
  if (include.messages) {
    out.messages = db.messages
      .filter((m) => m.ticketId === ticket.id)
      .sort((a, b) => a.createdAt - b.createdAt)
      .map((m) => ({ ...m }));
  }
  if (include.user) {
    out.user = ticket.userId ? { ...(db.users.get(ticket.userId) || {}) } : null;
  }
  return out;
}

function resetDb() {
  db.users.clear();
  db.tickets.clear();
  db.messages.length = 0;
  seq = 0;
}

function addUser({ role = 'ADMIN' } = {}) {
  const id = `user-${++seq}`;
  const user = {
    id,
    email: `${id}@example.com`,
    name: 'کاربر تست',
    phoneNumber: null,
    role,
    jobRole: null,
    isActive: true,
    tokenVersion: 0,
  };
  db.users.set(id, user);
  return user;
}

const prismaStub = {
  user: {
    findUnique: async ({ where }) => {
      if (where.id) return db.users.get(where.id) || null;
      return null;
    },
    findMany: async ({ where, select } = {}) => {
      let rows = [...db.users.values()];
      if (where?.role?.in) {
        rows = rows.filter((u) => where.role.in.includes(u.role) && (!where.isActive || u.isActive));
      }
      if (where?.id?.in) {
        rows = rows.filter((u) => where.id.in.includes(u.id));
      }
      if (select) {
        return rows.map((u) => Object.fromEntries(Object.keys(select).map((key) => [key, u[key]])));
      }
      return rows;
    },
  },
  supportTicket: {
    findUnique: async ({ where, include }) => {
      let ticket = null;
      if (where.id) ticket = db.tickets.get(where.id) || null;
      else if (where.trackingCode) {
        ticket = [...db.tickets.values()].find((t) => t.trackingCode === where.trackingCode) || null;
      }
      return ticket ? hydrate(ticket, include) : null;
    },
    findFirst: async ({ where, include }) => {
      const ticket = db.tickets.get(where.id);
      if (!ticket) return null;
      if (where.userId && ticket.userId !== where.userId) return null;
      return hydrate(ticket, include);
    },
    findMany: async ({ where, include }) => {
      const rows = [...db.tickets.values()]
        .filter((t) => !where?.userId || t.userId === where.userId)
        .sort((a, b) => b.createdAt - a.createdAt);
      return rows.map((t) => hydrate(t, include));
    },
    count: async () => 0,
    create: async ({ data }) => {
      const id = `ticket-${++seq}`;
      const now = new Date();
      const ticket = { id, ...data, closedAt: null, closedById: null, createdAt: now, updatedAt: now };
      db.tickets.set(id, ticket);
      return { ...ticket };
    },
    update: async ({ where, data }) => {
      const ticket = db.tickets.get(where.id);
      Object.assign(ticket, data, { updatedAt: new Date() });
      return { ...ticket };
    },
  },
  supportTicketMessage: {
    create: async ({ data }) => {
      const message = {
        id: `message-${++seq}`,
        ...data,
        readAt: data.readAt ?? null,
        createdAt: new Date(Date.now() + db.messages.length),
      };
      db.messages.push(message);
      return { ...message };
    },
    updateMany: async ({ where, data }) => {
      let count = 0;
      for (const m of db.messages) {
        if (m.ticketId !== where.ticketId) continue;
        if (typeof where.senderType === 'string' && m.senderType !== where.senderType) continue;
        if (where.senderType?.not && m.senderType === where.senderType.not) continue;
        if (where.senderType?.in && !where.senderType.in.includes(m.senderType)) continue;
        if (where.readAt === null && m.readAt !== null) continue;
        Object.assign(m, data);
        count += 1;
      }
      return { count };
    },
  },
  adminLog: { create: async () => ({}) },
};

// Keep the test process free of real Redis sockets.
const redisStub = {
  isOpen: false,
  isReady: false,
  connect: async () => {},
  get: async () => null,
  set: async () => 'OK',
  del: async () => 0,
  eval: async () => null,
  incrBy: async () => 0,
  expire: async () => true,
  quit: async () => {},
};
mock.module('../src/services/cache/redis-cache.js', {
  namedExports: {
    getCachedJson: async () => null,
    setCachedJson: async () => false,
    deleteCachedJson: async () => {},
    closeRedisCache: async () => {},
    incrementRateLimitCounter: async () => null,
    decrementRateLimitCounter: async () => false,
    resetRateLimitCounter: async () => false,
  },
});
mock.module('../src/config/redis.js', {
  defaultExport: redisStub,
  namedExports: { redis: redisStub },
});
mock.module('../src/config/database.js', {
  defaultExport: prismaStub,
  namedExports: { prisma: prismaStub },
});
// Notifications are not part of the ticket persistence flow under test.
mock.module('../src/services/notification.service.js', {
  namedExports: { createNotification: async () => null },
});

const { default: app } = await import('../src/app.js');

function withServer(fn) {
  return async () => {
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    try {
      await fn(`http://127.0.0.1:${server.address().port}`);
    } finally {
      await new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections?.();
      });
    }
  };
}

async function request(base, path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // keep the raw text on failure
  }
  return { status: response.status, json };
}

function tokenFor(user) {
  return signAccessToken({ sub: user.id, role: user.role, tokenVersion: 0 });
}

const PERSIAN = /[\u0600-\u06FF]/;

test('guest creates a ticket and looks it up by tracking code', withServer(async (base) => {
  resetDb();

  const created = await request(base, '/api/tickets', {
    method: 'POST',
    body: { subject: 'قطعی برق', message: 'ولتاژ شبکه نوسان دارد' },
  });
  assert.equal(created.status, 201, created.json?.message);
  const ticketId = created.json.data.ticket_id;
  const trackingCode = created.json.data.tracking_code;
  assert.ok(ticketId);
  assert.match(trackingCode, /^TKT-\d{4}-\d{6}$/);

  for (const prefix of ['/api/tickets', '/api/v1/tickets']) {
    const detail = await request(base, `${prefix}/${trackingCode}`);
    assert.equal(detail.status, 200, detail.json?.message);
    assert.equal(detail.json.data.id, ticketId);
    assert.equal(detail.json.data.trackingCode, trackingCode);
    assert.equal(detail.json.data.subject, 'قطعی برق');
    assert.equal(detail.json.data.messages.length, 1);
    assert.equal(detail.json.data.messages[0].text, 'ولتاژ شبکه نوسان دارد');
    assert.equal(detail.json.data.messages[0].senderRole, 'user');
  }
}));

test('authenticated user lists own tickets via /tickets alias and /tickets/my, then opens detail and replies', withServer(async (base) => {
  resetDb();
  const user = addUser({ role: 'ADMIN' });
  const token = tokenFor(user);

  const created = await request(base, '/api/tickets', {
    method: 'POST',
    token,
    body: { subject: 'مشکل کنتور', message: 'کنتور سه‌فاز خطا می‌دهد' },
  });
  assert.equal(created.status, 201, created.json?.message);
  const ticketId = created.json.data.ticket_id;
  const trackingCode = created.json.data.tracking_code;

  const aliasList = await request(base, '/api/tickets', { token });
  assert.equal(aliasList.status, 200, aliasList.json?.message);
  assert.ok(Array.isArray(aliasList.json.data));
  assert.equal(aliasList.json.data.length, 1);
  assert.equal(aliasList.json.data[0].id, ticketId);
  assert.equal(aliasList.json.data[0].messages[0].text, 'کنتور سه‌فاز خطا می‌دهد');

  const myList = await request(base, '/api/tickets/my', { token });
  assert.equal(myList.status, 200, myList.json?.message);
  assert.deepEqual(myList.json.data.map((t) => t.id), [ticketId]);

  const byId = await request(base, `/api/tickets/id/${ticketId}`, { token });
  assert.equal(byId.status, 200, byId.json?.message);
  assert.equal(byId.json.data.id, ticketId);

  // Single-segment detail: owners get their ticket by id through the combined handler.
  const combinedById = await request(base, `/api/tickets/${ticketId}`, { token });
  assert.equal(combinedById.status, 200, combinedById.json?.message);
  assert.equal(combinedById.json.data.id, ticketId);
  assert.equal(combinedById.json.data.trackingCode, trackingCode);

  const reply = await request(base, `/api/tickets/${ticketId}/messages`, {
    method: 'POST',
    token,
    body: { message: 'پیگیری شد' },
  });
  assert.equal(reply.status, 201, reply.json?.message);

  const afterReply = await request(base, `/api/tickets/${ticketId}`, { token });
  assert.equal(afterReply.status, 200, afterReply.json?.message);
  assert.equal(afterReply.json.data.messages.length, 2);
  assert.equal(afterReply.json.data.messages[1].text, 'پیگیری شد');
  assert.equal(afterReply.json.data.messages[1].senderRole, 'user');

  const emptyReply = await request(base, `/api/tickets/${ticketId}/messages`, {
    method: 'POST',
    token,
    body: { message: '   ' },
  });
  assert.equal(emptyReply.status, 400);
  assert.equal(emptyReply.json.message, 'متن پیام الزامی است.');
  assert.match(emptyReply.json.message, PERSIAN);
}));

test('single-segment lookup does not expose another owner ticket', withServer(async (base) => {
  resetDb();
  const owner = addUser({ role: 'ADMIN' });
  const other = addUser({ role: 'ADMIN' });
  const created = await request(base, '/api/tickets', {
    method: 'POST',
    token: tokenFor(owner),
    body: { subject: 'مالک', message: 'متن مالک' },
  });
  const ticketId = created.json.data.ticket_id;

  const byOther = await request(base, `/api/tickets/${ticketId}`, { token: tokenFor(other) });
  assert.equal(byOther.status, 404);
  assert.equal(byOther.json.code, 'NOT_FOUND');
  assert.equal(byOther.json.message, 'تیکت یافت نشد');
}));

test('ticket routes return Persian error messages for auth, validation and missing tickets', withServer(async (base) => {
  resetDb();

  const noAuth = await request(base, '/api/tickets/my');
  assert.equal(noAuth.status, 401);
  assert.equal(noAuth.json.code, 'UNAUTHORIZED');
  assert.match(noAuth.json.message, PERSIAN);
  assert.doesNotMatch(noAuth.json.message, /No bearer token|Invalid token|Access token/i);

  const badToken = await request(base, '/api/tickets', { token: 'not-a-real-token' });
  assert.equal(badToken.status, 401);
  assert.match(badToken.json.message, PERSIAN);
  assert.doesNotMatch(badToken.json.message, /Invalid token|jwt/i);

  const invalid = await request(base, '/api/tickets', { method: 'POST', body: {} });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.json.code, 'VALIDATION_ERROR');
  assert.equal(invalid.json.message, 'موضوع و متن تیکت الزامی است.');
  assert.match(invalid.json.message, PERSIAN);

  const missing = await request(base, '/api/tickets/TKT-2026-000000');
  assert.equal(missing.status, 404);
  assert.equal(missing.json.code, 'NOT_FOUND');
  assert.equal(missing.json.message, 'تیکت یافت نشد');
  assert.match(missing.json.message, PERSIAN);

  const unknownRoute = await request(base, '/api/not-a-real-route');
  assert.equal(unknownRoute.status, 404);
  assert.equal(unknownRoute.json.code, 'NOT_FOUND');
  assert.equal(unknownRoute.json.message, 'مورد درخواستی پیدا نشد.');
}));
