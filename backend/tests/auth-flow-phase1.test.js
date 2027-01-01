import test from 'node:test';
import assert from 'node:assert/strict';
import { mock } from 'node:test';

process.env.NODE_ENV = process.env.NODE_ENV || 'test';
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'unit-test-secret-unit-test-secret-1234';
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64);

const USERS = new Map();
const DEVICES = [];

const prismaStub = {
  user: {
    findUnique: async ({ where }) => {
      if (where.identifier) return [...USERS.values()].find((u) => u.identifier === where.identifier) ?? null;
      return null;
    },
    create: async ({ data }) => {
      const rec = { id: `user-${USERS.size + 1}`, ...data, role: data.role || 'USER', isActive: true, tokenVersion: 0 };
      USERS.set(rec.id, rec);
      return rec;
    },
    update: async ({ where, data }) => {
      const t = [...USERS.values()].find((u) => u.id === where.id);
      Object.assign(t, data);
      return t;
    },
  },
  device: {
    findMany: async () => [],
    findUnique: async () => null,
    create: async ({ data }) => ({ id: `dev-${DEVICES.length + 1}`, ...data }),
    update: async ({ data }) => ({ id: 'dev-1', ...data }),
  },
  pendingLogin: { create: async ({ data }) => ({ id: 'pl-1', ...data }) },
  adminNotification: { create: async ({ data }) => ({ id: 'an-1', ...data }) },
  activationCode: {
    findUnique: async ({ where }) => (where.code === '12345678' ? { id: 'ac-1', code: where.code, status: 'ACTIVE', expiresAt: new Date(Date.now() + 100000), usedAt: null, userId: null, identifier: '1234567890' } : null),
    update: async ({ data }) => ({ id: 'ac-1', ...data }),
  },
  refreshToken: {
    create: async ({ data }) => ({ id: 'rt-1', ...data }),
    findUnique: async () => null,
    findMany: async () => [],
    updateMany: async () => ({ count: 0 }),
  },
  adminLog: { create: async () => ({}) },
  $transaction: async (ops) => (typeof ops === 'function' ? ops(prismaStub) : ops),
};

mock.module('../src/config/database.js', { namedExports: { prisma: prismaStub }, defaultExport: prismaStub });
mock.module('../src/services/cache/redis-cache.js', { namedExports: { deleteCachedJson: async () => {}, getCachedJson: async () => null, setCachedJson: async () => false } });

const { deviceRegister, activate } = await import('../src/services/authFlow.service.js');

test('deviceRegister new user returns requires_activation_code', async () => {
  USERS.clear();
  const res = await deviceRegister({ identifier: '1234567890', installation_id: 'inst-1', device_info: { platform: 'android' } }, { ip: '1.2.3.4', headers: { 'user-agent': 'ua' } });
  assert.equal(res.requires_activation_code, true);
});

test('activate with valid code returns tokens', async () => {
  USERS.clear();
  const user = await prismaStub.user.create({ data: { identifier: '1234567890', name: 'u', status: 'Active', role: 'USER' } });
  // make findUnique return this user by identifier
  const origFind = prismaStub.user.findUnique;
  prismaStub.user.findUnique = async ({ where }) => (where.identifier ? user : null);
  const res = await activate({ identifier: '1234567890', installation_id: 'inst-1', code: '12345678', device_info: { platform: 'android' } }, { ip: '1.2.3.4', headers: { 'user-agent': 'ua' } });
  assert.ok(res.access_token);
  assert.ok(res.refresh_token);
  assert.ok(res.device_id);
  prismaStub.user.findUnique = origFind;
});
