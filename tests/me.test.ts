import { beforeEach, describe, expect, it } from 'vitest';
import { PERMISSIONS } from '../src/auth/constants/Permissions.js';
import AuthService from '../src/auth/services/AuthService.js';
import prisma from '../src/database/prisma.js';
import type { Role } from '../src/user/constants/Roles.js';
import { signInAs } from './helpers/auth.js';
import { resetTestDb } from './helpers/db.js';

const me = async (id: string) =>
  AuthService.me(await prisma.user.findUniqueOrThrow({ where: { id } }));

beforeEach(async () => {
  await resetTestDb();
});

describe('AuthService.me', () => {
  it('returns a customer as-is, with no jobs or permissions', async () => {
    const { id } = await signInAs('CUSTOMER');
    const result = await me(id);
    expect(result).toMatchObject({ id, role: 'CUSTOMER' });
    expect(result).not.toHaveProperty('jobs');
    expect(result).not.toHaveProperty('permissions');
  });

  it("gives an admin their jobs and the union of the jobs' permissions", async () => {
    const { id } = await signInAs('ADMIN', ['customers:read']);
    const result = await me(id);
    expect(result).toMatchObject({ role: 'ADMIN', permissions: ['customers:read'] });
    expect(result).toHaveProperty('jobs', [{ id: expect.any(String), name: expect.any(String) }]);
  });

  it.each<[Role, unknown[], readonly string[]]>([
    ['SUPER_ADMIN', [], PERMISSIONS],
    ['ADMIN', [], []],
  ])('%s with no jobs: jobs %j', async (role, jobs, permissions) => {
    const { id } = await signInAs(role);
    expect(await me(id)).toMatchObject({ jobs, permissions: [...permissions] });
  });
});
