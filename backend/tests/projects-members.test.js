import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

// listProjectMembers must not serve a roster to a non-member even if a future
// caller forgets the route middleware.
const state = { membership: { id: 'm-1' }, listCalls: 0 };

const prismaStub = {
  projectMember: {
    findFirst: async () => state.membership,
    findMany: async () => {
      state.listCalls += 1;
      return [];
    },
  },
};

mock.module('../src/config/database.js', {
  defaultExport: prismaStub,
  namedExports: { prisma: prismaStub },
});

const { listProjectMembers, canAssignProjectRole } = await import(
  '../src/modules/projects/projects.service.js'
);

test('a non-member cannot list the project roster', async () => {
  state.membership = null;
  state.listCalls = 0;

  await assert.rejects(
    () => listProjectMembers({ projectId: 'p-1', userId: 'outsider' }),
    (error) => error.status === 404 && error.code === 'PROJECT_NOT_FOUND',
  );
  assert.equal(state.listCalls, 0, 'the roster query must not run for a non-member');
});

test('an active member can list the roster', async () => {
  state.membership = { id: 'm-1' };
  state.listCalls = 0;

  const members = await listProjectMembers({ projectId: 'p-1', userId: 'member-1' });

  assert.deepEqual(members, []);
  assert.equal(state.listCalls, 1);
});

test('only the owner may appoint a manager', () => {
  assert.equal(canAssignProjectRole('OWNER', 'MANAGER'), true);
  assert.equal(canAssignProjectRole('MANAGER', 'MANAGER'), false);
  assert.equal(canAssignProjectRole('MANAGER', 'MEMBER'), true);
  assert.equal(canAssignProjectRole('MANAGER', 'VIEWER'), true);
});