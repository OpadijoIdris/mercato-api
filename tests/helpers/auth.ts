import { randomUUID } from 'node:crypto';
import type { Permission } from '../../src/auth/constants/Permissions.js';
import prisma from '../../src/database/prisma.js';
import type { Role } from '../../src/user/constants/Roles.js';
import jwt from '../../src/util/jwt.js';

// Inserts a user with the given role and returns its id and Authorization header. For an ADMIN,
// `permissions` become one job the admin holds (none by default, so they can do nothing).
export async function signInAs(
  role: Role,
  permissions: Permission[] = [],
): Promise<{ id: string; bearer: string }> {
  const { id } = await prisma.user.create({
    data: {
      email: `${randomUUID()}@test.com`,
      firstName: 'Test',
      lastName: 'User',
      role,
      ...(permissions.length > 0 && {
        jobs: { create: { job: { create: { name: `Job ${randomUUID()}`, permissions } } } },
      }),
    },
  });
  return { id, bearer: `Bearer ${jwt.sign(id, role)}` };
}
