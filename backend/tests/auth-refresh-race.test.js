import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

// Concurrent refresh: the loser must fail with 401 without touching the winner's
// sessions (previously it revoked every active token for the user).
let claimAttempts = 0;
let createCalls = 0;
let userUpdateCalls = 0;

const tx = {
  refreshToken: {
    updateMany: async () => {
      claimAttempts += 1;
      return { count: 0 };
    },
    create: async () => {
      createCalls += 1;
      throw new Error('must not create a token after a failed claim');
    },
  },
};

const prismaStub = {
  refreshToken: {
    findUnique: async () => ({
      id: 'token-1',
      tokenHash: 'hash',
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      userId: 'user-1',
      user: { id: 'user-1', role: 'USER', jobRole: null, isActive: true, tokenVersion: 0 },
    }),
  },
  $transaction: async (callback) => callback(tx),
  user: {
    update: async () => {
      userUpdateCalls += 1;
      throw new Error('must not revoke the user sessions');
    },
  },
};

mock.module('../src/config/database.js', {
  defaultExport: prismaStub,
  namedExports: { prisma: prismaStub },
});

const { refresh } = await import('../src/services/auth.service.js');

test('a lost refresh race returns 401 without revoking other sessions', async () => {
  await assert.rejects(
    () => refresh('old-refresh-token', null),
    (error) => error.status === 401 && error.code === 'UNAUTHORIZED',
  );

  assert.equal(claimAttempts, 1, 'exactly one claim attempt');
  assert.equal(createCalls, 0, 'no new token is created');
  assert.equal(userUpdateCalls, 0, 'no tokenVersion bump / mass revocation');
});