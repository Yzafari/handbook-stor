import 'dotenv/config';
import test, { mock } from 'node:test';

// The WebSocket test runs without a live Redis; keep pub/sub disabled.
process.env.REALTIME_PUBSUB = 'off';
import assert from 'node:assert/strict';
import http from 'node:http';
import WebSocket from 'ws';

const state = {
  user: { id: 'u1', isActive: true, tokenVersion: 0 },
  membership: null, // { id, status }
  memberList: [],
  projectResult: null,
  cursorMessage: null,
  listWhere: null,
  created: [],
  notifications: [],
  updated: [],
};

function reset() {
  state.membership = null;
  state.memberList = [];
  state.projectResult = null;
  state.cursorMessage = null;
  state.listWhere = null;
  state.created = [];
  state.notifications = [];
  state.updated = [];
}

const prismaStub = {
  $transaction: async (callback) => callback(prismaStub),
  user: {
    findUnique: async () => state.user,
    findFirst: async () => state.user,
  },
  conversation: {
    findFirst: async () => ({ id: 'pub-1', title: 'گفت‌وگوی عمومی', isClosed: false, kind: 'PUBLIC' }),
    create: async () => ({ id: 'pub-1', title: 'گفت‌وگوی عمومی', isClosed: false, kind: 'PUBLIC' }),
    update: async (args) => ({ id: 'conv-1', ...args.data }),
  },
  conversationMember: {
    findUnique: async () => state.membership,
    findFirst: async () => state.membership,
    findMany: async () => state.memberList,
    update: async (args) => ({ id: 'cm-1', ...args.data }),
    upsert: async (args) => ({ id: 'cm-1', ...args.create, ...args.update }),
  },
  conversationMessage: {
    findFirst: async () => state.cursorMessage,
    findMany: async (args) => {
      state.listWhere = args.where;
      return [];
    },
    create: async (args) => {
      state.created.push(args);
      return {
        id: 'msg-new',
        conversationId: args.data.conversationId,
        content: args.data.content ?? null,
        type: args.data.type || 'TEXT',
        topic: args.data.topic ?? null,
        attachments: args.data.attachments ?? null,
        mentions: args.data.mentions ?? [],
        metadata: args.data.metadata ?? null,
        createdAt: new Date(),
        editedAt: null,
        deletedAt: null,
        sender: { id: args.data.senderId, name: 'علی', avatarUrl: null, jobRole: null, chatAlias: 'ali' },
      };
    },
    update: async (args) => {
      state.updated.push(args);
      return { id: args.where?.id || 'msg-1', ...args.data };
    },
    updateMany: async () => ({ count: 1 }),
  },
  project: {
    findFirst: async () => state.projectResult,
    findUnique: async () => ({ name: 'پروژه آزمایشی' }),
  },
  projectMember: {
    findFirst: async () => null,
    findUnique: async () => null,
  },
  notification: {
    create: async (args) => {
      state.notifications.push(args.data);
      return { id: 'n-1', ...args.data };
    },
  },
};

mock.module('../src/config/database.js', {
  defaultExport: prismaStub,
  namedExports: { prisma: prismaStub },
});

const chatService = await import('../src/modules/chat/chat.service.js');
const projectsService = await import('../src/modules/projects/projects.service.js');
const realtime = await import('../src/services/realtime.service.js');
const { signAccessToken } = await import('../src/utils/jwt.util.js');

test('a non-member reading project messages gets 403', async () => {
  reset();
  // Project row is returned for the membership filter in real DB only when the
  // user is a member; here the conversation membership is missing, which must
  // still be rejected with 403.
  state.projectResult = {
    id: 'p-1',
    conversation: { id: 'conv-1', isClosed: false, members: [] },
    members: [{ projectRole: { key: 'MEMBER', permissions: [{ permission: 'conversation:read' }] } }],
  };

  await assert.rejects(
    () => projectsService.listConversationMessages({ projectId: 'p-1', userId: 'u1' }),
    (error) => error.status === 403 && error.code === 'CONVERSATION_MEMBERSHIP_REQUIRED'
  );
});

test('project A messages are queried only in project A conversation and cursors do not cross projects', async () => {
  reset();
  const access = {
    id: 'p-b',
    conversation: { id: 'conv-b', isClosed: false, members: [{ id: 'cm-b' }] },
    members: [{ projectRole: { key: 'MEMBER', permissions: [{ permission: 'conversation:read' }] } }],
  };
  state.projectResult = access;
  state.cursorMessage = null;

  await projectsService.listConversationMessages({ projectId: 'p-b', userId: 'u1', limit: 20 });
  assert.equal(state.listWhere.conversationId, 'conv-b');

  // A cursor id that belongs to another project is rejected (findFirst is
  // scoped by conversationId in the real query).
  await assert.rejects(
    () => projectsService.listConversationMessages({ projectId: 'p-b', userId: 'u1', cursor: 'msg-from-project-a' }),
    (error) => error.status === 400 && error.code === 'INVALID_MESSAGE_CURSOR'
  );
});

test('an invalid @alias is accepted but sends no mention notification', async () => {
  reset();
  state.membership = { id: 'cm-1', status: 'ACTIVE' };
  state.memberList = [
    { userId: 'u1', user: { name: 'علی', chatAlias: 'ali' } },
    { userId: 'u2', user: { name: 'مریم', chatAlias: 'maryam' } },
  ];

  const message = await chatService.sendPublicMessage({
    userId: 'u1',
    payload: { content: 'سلام @ghost', mentionedUserIds: ['outsider'] },
  });

  assert.deepEqual(message.mentions, []);
  const forU2 = state.notifications.filter((item) => item.userId === 'u2');
  assert.equal(forU2.length, 1);
  assert.equal(forU2[0].type, 'PUBLIC_CHAT_MESSAGE');
  assert.equal(forU2.some((item) => item.type === 'CHAT_MENTION'), false);

  reset();
  state.membership = { id: 'cm-1', status: 'ACTIVE' };
  state.memberList = [
    { userId: 'u1', user: { name: 'علی', chatAlias: 'ali' } },
    { userId: 'u2', user: { name: 'مریم', chatAlias: 'maryam' } },
  ];
  const mention = await chatService.sendPublicMessage({
    userId: 'u1',
    payload: { content: 'سلام @maryam' },
  });
  assert.deepEqual(mention.mentions, ['u2']);
  assert.equal(state.notifications.find((item) => item.userId === 'u2')?.type, 'CHAT_MENTION');
});

test('WebSocket rejects project and public rooms without membership, allows members, and blocks foreign origins', async () => {
  reset();
  const server = http.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const wss = realtime.attachRealtime(server);
  const token = signAccessToken({ sub: 'u1', tokenVersion: 0, role: 'USER' });
  const url = `ws://127.0.0.1:${port}/ws?token=${token}`;

  const openClient = (options = {}) =>
    new Promise((resolve, reject) => {
      const ws = new WebSocket(url, options);
      const messages = [];
      ws.on('message', (raw) => messages.push(JSON.parse(raw.toString())));
      ws.on('open', () => resolve({ ws, messages, close: () => ws.close() }));
      ws.on('error', reject);
    });
  const waitFor = async (predicate, timeoutMs = 1500) => {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (predicate()) return true;
      await new Promise((r) => setTimeout(r, 20));
    }
    return false;
  };

  try {
    // Non-member project room: FORBIDDEN error, no event received.
    state.projectResult = null;
    const outsider = await openClient();
    assert.ok(await waitFor(() => outsider.messages.some((m) => m.type === 'connected')));
    outsider.ws.send(JSON.stringify({ type: 'subscribe', room: 'project:secret' }));
    assert.ok(
      await waitFor(() =>
        outsider.messages.some((m) => m.type === 'error' && m.code === 'FORBIDDEN' && m.room === 'project:secret')
      )
    );
    realtime.publishToRoom('project:secret', 'chat.message.created', { secret: true });
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(outsider.messages.some((m) => m.type === 'event'), false);

    // Public room without active membership: FORBIDDEN.
    state.membership = null;
    outsider.ws.send(JSON.stringify({ type: 'subscribe', room: 'public:pub-1' }));
    assert.ok(
      await waitFor(() =>
        outsider.messages.some((m) => m.type === 'error' && m.code === 'FORBIDDEN' && m.room === 'public:pub-1')
      )
    );

    // Active member: can subscribe to the project room and receives events.
    state.projectResult = { id: 'p-1', conversation: { id: 'conv-1' } };
    state.membership = { id: 'cm-1', status: 'ACTIVE' };
    outsider.ws.send(JSON.stringify({ type: 'subscribe', room: 'project:p-1' }));
    await new Promise((r) => setTimeout(r, 100));
    realtime.publishToRoom('project:p-1', 'chat.message.created', { projectId: 'p-1' });
    assert.ok(await waitFor(() => outsider.messages.some((m) => m.type === 'event' && m.payload?.projectId === 'p-1')));

    // An event published by another backend instance through Redis pub/sub is
    // delivered to local sockets in the targeted room.
    const delivered = realtime.handlePubSubMessage(
      JSON.stringify({
        origin: 'other-instance',
        event: 'chat.message.created',
        payload: { projectId: 'p-1', fromPubSub: true },
        targets: { rooms: ['project:p-1'] },
      })
    );
    assert.equal(delivered, 1);
    assert.ok(
      await waitFor(() =>
        outsider.messages.some((m) => m.type === 'event' && m.payload?.fromPubSub === true)
      )
    );
    assert.equal(realtime.handlePubSubMessage('not-json'), 0);
    outsider.close();

    // Foreign browser origin is rejected at the handshake when CORS_ORIGINS is set.
    const previous = process.env.CORS_ORIGINS;
    process.env.CORS_ORIGINS = 'https://allowed.example';
    try {
      const rejected = await new Promise((resolve) => {
        const ws = new WebSocket(url, { origin: 'https://evil.example' });
        ws.on('open', () => resolve(false));
        ws.on('error', () => resolve(true));
      });
      assert.equal(rejected, true);
    } finally {
      process.env.CORS_ORIGINS = previous;
    }
  } finally {
    await new Promise((resolve) => wss.close(() => resolve()));
    await new Promise((resolve) => server.close(() => resolve()));
  }
});
