import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

// The service imports Prisma at load time; these tests only inspect the role
// seeds and the assignment policy.
const prismaStub = { $transaction: async () => { throw new Error('not used'); } };
mock.module('../src/config/database.js', {
  defaultExport: prismaStub,
  namedExports: { prisma: prismaStub },
});

const {
  PROJECT_ROLE_KEYS,
  MANAGER_ASSIGNABLE_ROLES,
  canAssignProjectRole,
} = await import('../src/modules/projects/projects.service.js');

test('the advertised role keys match the seeded project roles', () => {
  assert.deepEqual(PROJECT_ROLE_KEYS, [
    'OWNER',
    'MANAGER',
    'SUPERVISOR',
    'DESIGNER',
    'TECHNICIAN',
    'USER',
    'MEMBER',
    'VIEWER',
  ]);
  assert.equal(PROJECT_ROLE_KEYS.includes('ADMIN'), false, 'there is no ADMIN project role');
});

test('managers may assign only seeded non-manager roles', () => {
  assert.deepEqual(MANAGER_ASSIGNABLE_ROLES, ['SUPERVISOR', 'DESIGNER', 'TECHNICIAN', 'USER', 'MEMBER', 'VIEWER']);
  for (const key of MANAGER_ASSIGNABLE_ROLES) {
    assert.equal(PROJECT_ROLE_KEYS.includes(key), true, `${key} must exist in the seeds`);
  }
  assert.equal(MANAGER_ASSIGNABLE_ROLES.includes('ADMIN'), false);
  assert.equal(MANAGER_ASSIGNABLE_ROLES.includes('OWNER'), false);
});

test('the assignment policy still allows owners to appoint managers', () => {
  assert.equal(canAssignProjectRole('OWNER', 'MANAGER'), true);
  assert.equal(canAssignProjectRole('MANAGER', 'MANAGER'), false);
  assert.equal(canAssignProjectRole('MANAGER', 'MEMBER'), true);
  assert.equal(canAssignProjectRole('MANAGER', 'VIEWER'), true);
  assert.equal(canAssignProjectRole('MANAGER', 'DESIGNER'), true);
  assert.equal(canAssignProjectRole('MANAGER', 'TECHNICIAN'), true);
  assert.equal(canAssignProjectRole('MANAGER', 'SUPERVISOR'), true);
});