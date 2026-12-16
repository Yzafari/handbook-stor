import test from 'node:test';
import assert from 'node:assert/strict';
import { mock } from 'node:test';

const calls = {};
const state = {
  existing: null,
  updated: null,
  rows: [],
  total: 0,
};

const prisma = {
  supportTicket: {
    findUnique: async (args) => {
      calls.findUnique = args;
      return state.existing;
    },
    update: async (args) => {
      calls.update = args;
      return state.updated;
    },
    findMany: async (args) => {
      calls.findMany = args;
      return state.rows;
    },
    count: async (args) => {
      calls.count = args;
      return state.total;
    },
  },
  adminLog: {
    create: async (args) => {
      calls.audit = args;
      return {};
    },
  },
};

mock.module('../src/config/database.js', {
  defaultExport: prisma,
  namedExports: { prisma },
});

const { replyToSupportTicket, listSupportTickets } = await import(
  '../src/services/admin.service.js'
);

const ticket = {
  id: 'ticket-1',
  userId: 'user-1',
  subject: 'مشکل ورود',
  message: 'وارد حساب نمی‌شوم',
  status: 'OPEN',
};

test('replyToSupportTicket persists reply, repliedAt and repliedById', async () => {
  for (const key of Object.keys(calls)) delete calls[key];
  state.existing = ticket;
  const repliedAt = new Date('2026-12-16T10:00:00.000Z');
  state.updated = {
    ...ticket,
    status: 'CLOSED',
    reply: 'پاسخ تست',
    repliedAt,
    repliedById: 'admin-1',
    repliedBy: { id: 'admin-1', email: 'admin@example.com', name: 'مدیر ارشد' },
  };

  const result = await replyToSupportTicket({
    id: 'ticket-1',
    body: { reply: '  پاسخ تست  ', status: 'closed' },
    actor: { id: 'admin-1', role: 'SUPER_ADMIN' },
    req: {},
  });

  assert.equal(calls.update.where.id, 'ticket-1');
  assert.equal(calls.update.data.reply, 'پاسخ تست');
  assert.equal(calls.update.data.status, 'CLOSED');
  assert.equal(calls.update.data.repliedById, 'admin-1');
  assert.ok(calls.update.data.repliedAt instanceof Date);
  assert.equal(calls.update.include.repliedBy.select.name, true);
  assert.equal(result.reply, 'پاسخ تست');
  assert.equal(result.repliedById, 'admin-1');
  assert.equal(result.repliedAt, repliedAt);
  assert.equal(result.repliedBy.fullName, 'مدیر ارشد');
  assert.equal(JSON.parse(calls.audit.data.details).metadata.replyLength, 'پاسخ تست'.length);
});

test('replyToSupportTicket defaults status to ANSWERED', async () => {
  for (const key of Object.keys(calls)) delete calls[key];
  state.existing = ticket;
  state.updated = { ...ticket, status: 'ANSWERED', reply: 'پاسخ' };

  const result = await replyToSupportTicket({
    id: 'ticket-1',
    body: { reply: 'پاسخ' },
    actor: { id: 'admin-1' },
    req: {},
  });

  assert.equal(calls.update.data.status, 'ANSWERED');
  assert.equal(result.status, 'ANSWERED');
});

test('replyToSupportTicket rejects an empty reply without updating', async () => {
  for (const key of Object.keys(calls)) delete calls[key];
  state.existing = ticket;

  await assert.rejects(
    () => replyToSupportTicket({ id: 'ticket-1', body: { reply: '   ' }, actor: { id: 'admin-1' } }),
    (error) => error.status === 400 && error.code === 'VALIDATION_ERROR',
  );
  assert.equal(calls.update, undefined);
});

test('listSupportTickets returns reply metadata and repliedBy name', async () => {
  for (const key of Object.keys(calls)) delete calls[key];
  state.rows = [
    {
      ...ticket,
      reply: 'پاسخ ذخیره‌شده',
      repliedAt: new Date('2026-12-16T10:00:00.000Z'),
      repliedById: 'admin-1',
      user: { id: 'user-1', email: 'user@example.com', name: 'کاربر تست' },
      repliedBy: { id: 'admin-1', email: 'admin@example.com', name: 'مدیر ارشد' },
    },
  ];
  state.total = 1;

  const result = await listSupportTickets({ page: 1, limit: 10 });

  assert.equal(calls.findMany.include.repliedBy.select.id, true);
  assert.equal(calls.findMany.include.repliedBy.select.email, true);
  assert.equal(calls.findMany.include.repliedBy.select.name, true);
  assert.equal(result.items[0].reply, 'پاسخ ذخیره‌شده');
  assert.equal(result.items[0].repliedById, 'admin-1');
  assert.ok(result.items[0].repliedAt instanceof Date);
  assert.equal(result.items[0].repliedBy.fullName, 'مدیر ارشد');
  assert.equal(result.items[0].user.fullName, 'کاربر تست');
});
