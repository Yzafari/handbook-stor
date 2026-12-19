import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

const state = {
  publicConversation: { id: 'pub-1', title: 'گفت‌وگوی عمومی', isClosed: false, kind: 'PUBLIC' },
  membership: null,
  listResult: [],
  createResult: null,
  updateResult: null,
  created: [],
  updated: [],
  memberList: [],
  projectResult: null,
  projectName: { name: 'پروژه آزمایشی' },
  findResult: { id: 'msg-1', senderId: 'u2', deletedAt: null },
};

function reset() {
  state.membership = null;
  state.listResult = [];
  state.created = [];
  state.updated = [];
  state.memberList = [];
  state.projectResult = null;
  state.findResult = { id: 'msg-1', senderId: 'u2', deletedAt: null };
}

const prismaStub = {
  $transaction: async (callback) => callback(prismaStub),
  conversation: {
    findFirst: async () => state.publicConversation,
    findUnique: async () => ({ isClosed: false, closedAt: null }),
    create: async () => state.publicConversation,
    update: async (args) => {
      state.updated.push(args);
      return state.updateResult || { id: 'pub-1', isClosed: Boolean(args.data.isClosed), closedAt: args.data.closedAt, closedById: args.data.closedById };
    },
  },
  conversationMember: {
    findUnique: async () => state.membership,
    findMany: async () => state.memberList,
    findFirst: async () => null,
    update: async (args) => {
      state.updated.push(args);
      return { id: 'cm-1', ...args.data };
    },
    upsert: async (args) => ({ id: 'cm-1', ...args.create, ...args.update }),
  },
  conversationMessage: {
    findFirst: async () => state.findResult,
    findMany: async () => state.listResult,
    create: async (args) => {
      state.created.push(args);
      return {
        id: 'msg-1',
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
        sender: { id: args.data.senderId, name: 'علی', avatarUrl: null, jobRole: null, chatAlias: null },
      };
    },
    update: async (args) => {
      state.updated.push(args);
      return {
        id: args.where.id,
        conversationId: 'pub-1',
        content: args.data.content ?? null,
        type: 'TEXT',
        topic: null,
        attachments: null,
        mentions: [],
        metadata: null,
        createdAt: new Date(),
        editedAt: args.data.editedAt ?? null,
        deletedAt: args.data.deletedAt ?? null,
        sender: { id: 'u1', name: 'علی', avatarUrl: null, jobRole: null, chatAlias: null },
      };
    },
    updateMany: async () => ({ count: 1 }),
  },
  project: {
    findFirst: async (args) => {
      if (args?.select?.conversation) return state.projectResult;
      return state.projectResult ? { id: state.projectResult.id, conversation: state.projectResult.conversation } : null;
    },
    findUnique: async () => state.projectName,
  },
  projectMember: {
    findFirst: async () => null,
  },
  user: {
    findUnique: async () => ({ id: 'u1', isActive: true }),
    findFirst: async () => ({ id: 'u1', isActive: true }),
  },
  notification: { create: async () => ({ id: 'n-1' }) },
};

mock.module('../src/config/database.js', {
  defaultExport: prismaStub,
  namedExports: { prisma: prismaStub },
});

const chatService = await import('../src/modules/chat/chat.service.js');
const chatShared = await import('../src/modules/chat/chat.shared.js');
const projectsService = await import('../src/modules/projects/projects.service.js');

test('a user disabled by admin cannot join or read the public group', async () => {
  reset();
  state.membership = { id: 'cm-1', status: 'DISABLED', joinedAt: new Date(), leftAt: null };

  await assert.rejects(
    () => chatService.joinPublicChat({ userId: 'u1' }),
    (error) => error.status === 403 && error.code === 'PUBLIC_CHAT_DISABLED'
  );
  await assert.rejects(
    () => chatService.listPublicMessages({ userId: 'u1', db: prismaStub }),
    (error) => error.status === 403 && error.code === 'PUBLIC_CHAT_DISABLED'
  );
  state.membership = { id: 'cm-1', status: 'LEFT', joinedAt: new Date(), leftAt: new Date() };
  await assert.rejects(
    () => chatService.sendPublicMessage({ userId: 'u1', payload: { content: 'سلام' }, db: prismaStub }),
    (error) => error.status === 403 && error.code === 'PUBLIC_CHAT_MEMBERSHIP_REQUIRED'
  );
  assert.equal(state.created.length, 0);
});

test('public chat messages are always scoped to the public conversation', async () => {
  reset();
  state.membership = { id: 'cm-1', status: 'ACTIVE', joinedAt: new Date(), leftAt: null };
  state.listResult = [
    {
      id: 'm1', conversationId: 'pub-1', content: 'سلام', type: 'TEXT', topic: null,
      attachments: null, mentions: [], metadata: null,
      createdAt: new Date(), editedAt: null, deletedAt: null,
      sender: { id: 'u1', name: 'علی', avatarUrl: null, jobRole: null, chatAlias: null },
    },
  ];

  const result = await chatService.listPublicMessages({ userId: 'u1', db: prismaStub });
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].conversationId, 'pub-1');
});

test('public message validation rejects foreign attachment urls and oversized files', () => {
  assert.throws(
    () => chatShared.validateMessagePayload({
      content: 'x',
      attachments: [{ url: '/uploads/chat/../secret.jpg', size: 100 }],
    }),
    (error) => error.code === 'INVALID_ATTACHMENT_URL'
  );
  assert.throws(
    () => chatShared.validateMessagePayload({
      content: 'x',
      attachments: [{ url: '/uploads/chat/a.jpg', size: 3 * 1024 * 1024 }],
    }),
    (error) => error.code === 'ATTACHMENT_TOO_LARGE'
  );
  assert.throws(
    () => chatShared.validateMessagePayload({ content: '   ' }),
    (error) => error.code === 'INVALID_MESSAGE_CONTENT'
  );
  assert.throws(
    () => chatShared.validateMessagePayload({ type: 'LINK', content: 'link' }),
    (error) => error.code === 'LINK_REQUIRED'
  );
  const valid = chatShared.validateMessagePayload({
    type: 'LINK',
    content: 'لینک',
    metadata: { url: 'https://example.com/doc', latitude: 35.7, longitude: 51.4 },
  });
  assert.equal(valid.type, 'LINK');
  assert.equal(valid.metadata.latitude, 35.7);
});

test('a non-author non-admin cannot delete a public message, but an admin can', async () => {
  reset();
  state.membership = { id: 'cm-1', status: 'ACTIVE', joinedAt: new Date(), leftAt: null };

  await assert.rejects(
    () => chatService.deletePublicMessage({ userId: 'u1', role: 'USER', messageId: 'msg-1', db: prismaStub }),
    (error) => error.status === 403 && error.code === 'MESSAGE_DELETE_FORBIDDEN'
  );
  assert.equal(state.updated.length, 0);

  const deleted = await chatService.deletePublicMessage({
    userId: 'u1', role: 'ADMIN', messageId: 'msg-1', db: prismaStub,
  });
  assert.equal(deleted.isDeleted, true);
  assert.equal(state.updated.length, 1);
});

test('mentions resolve only to active members and @alias tokens', async () => {
  const db = {
    conversationMember: {
      findMany: async () => [
        { userId: 'u1', user: { name: 'علی رضایی', chatAlias: 'ali' } },
        { userId: 'u2', user: { name: 'مریم', chatAlias: null } },
      ],
    },
  };
  const mentions = await chatShared.resolveMentions({
    db,
    conversationId: 'pub-1',
    content: 'سلام @ali و @unknown',
    mentionedUserIds: ['u2', 'outsider'],
  });
  assert.deepEqual(mentions.sort(), ['u1', 'u2']);
});

test('a non-member of a project cannot send to its conversation (isolation)', async () => {
  reset();
  state.projectResult = null;

  await assert.rejects(
    () => projectsService.sendConversationMessage({
      projectId: 'p-secret', userId: 'outsider', content: 'سلام',
    }),
    (error) => error.status === 404 && error.code === 'PROJECT_NOT_FOUND'
  );
  assert.equal(state.created.length, 0);
});

test('closed project chat lets only the manager send; others are read-only', async () => {
  reset();
  const baseProject = {
    id: 'p-1',
    conversation: { id: 'conv-1', isClosed: true, members: [{ id: 'cm-1' }] },
  };

  state.projectResult = {
    ...baseProject,
    members: [{
      projectRole: {
        key: 'DESIGNER',
        permissions: [{ permission: 'conversation:read' }, { permission: 'conversation:write' }],
      },
    }],
  };
  await assert.rejects(
    () => projectsService.sendConversationMessage({ projectId: 'p-1', userId: 'u1', content: 'سلام' }),
    (error) => error.status === 403 && error.code === 'CONVERSATION_CLOSED_READ_ONLY'
  );
  assert.equal(state.created.length, 0);

  state.projectResult = {
    ...baseProject,
    members: [{
      projectRole: {
        key: 'MANAGER',
        permissions: [{ permission: 'conversation:read' }, { permission: 'conversation:write' }],
      },
    }],
  };
  const message = await projectsService.sendConversationMessage({
    projectId: 'p-1', userId: 'u1', content: 'پیام مدیر', topic: 'TRANSFORMER',
  });
  assert.equal(message.content, 'پیام مدیر');
  assert.equal(message.topic, 'TRANSFORMER');
  assert.equal(state.created.length, 1);
});
