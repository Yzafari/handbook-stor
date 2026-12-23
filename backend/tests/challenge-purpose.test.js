import test from 'node:test';
import assert from 'node:assert/strict';
import { mock } from 'node:test';

const DEVICES = [{ id: 'dev-1', userId: 'user-1', platform: 'MOBILE', installationId: 'inst-1', isActive: true, publicKey: 'pk' }];
const PENDING = new Map();

const prismaStub = {
  device: {
    findFirst: async ({ where }) => DEVICES.find(d => d.installationId === where.installationId && d.isActive === where.isActive) ?? null,
    findMany: async () => [],
    findUnique: async () => null,
    create: async ({ data }) => ({ id: 'dev-1', ...data }),
    update: async ({ data }) => ({ id: 'dev-1', ...data }),
  },
  pendingLogin: {
    findUnique: async ({ where }) => PENDING.get(where.id) ?? null,
    create: async ({ data }) => { const r = { id: 'pl-1', ...data }; PENDING.set(r.id, r); return r; },
    update: async ({ where, data }) => { const r = PENDING.get(where.id); Object.assign(r, data); return r; },
  },
  deviceChallenge: {
    create: async ({ data }) => ({ id: 'ch-1', ...data }),
    findUnique: async () => null,
    updateMany: async () => ({ count: 1 }),
    update: async ({ data }) => ({ id: 'ch-1', ...data }),
  },
  user: { findUnique: async () => ({ id: 'user-1', role: 'USER' }) },
  refreshToken: { create: async ({ data }) => ({ id: 'rt-1', ...data }) },
  adminNotification: { create: async ({ data }) => ({ id: 'an-1', ...data }) },
  adminLog: { create: async () => ({}) },
  $transaction: async (ops) => (typeof ops === 'function' ? ops(prismaStub) : ops),
};

mock.module('../src/config/database.js', { namedExports: { prisma: prismaStub }, defaultExport: prismaStub });
mock.module('../src/services/cache/redis-cache.js', { namedExports: { deleteCachedJson: async () => {}, getCachedJson: async () => null, setCachedJson: async () => false } });

const { issueChallenge } = await import('../src/services/authFlow.service.js');

test('issueChallenge LOGIN requires pending_login_id', async () => {
  await assert.rejects(
    () => issueChallenge({ installation_id: 'inst-1', purpose: 'LOGIN' }, { path: '/api/auth/login/challenge' }),
    (e) => e.code === 'INVALID_PENDING_LOGIN'
  );
});

test('issueChallenge device-only succeeds without pending_login_id', async () => {
  const res = await issueChallenge({ installation_id: 'inst-1', purpose: 'DEVICE_REGISTER' }, { path: '/api/auth/device/challenge' });
  assert.ok(res.challenge_id || res.challengeId);
});