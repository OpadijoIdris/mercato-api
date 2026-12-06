import { randomUUID } from 'node:crypto';
import prisma from '../../src/database/prisma.js';
import type { Role } from '../../src/user/constants/Roles.js';
import jwt from '../../src/util/jwt.js';

// Inserts a user with the given role and returns its id and Authorization header.
export async function signInAs(role: Role): Promise<{ id: string; bearer: string }> {
  const { id } = await prisma.user.create({
    data: { email: `${randomUUID()}@test.com`, firstName: 'Test', lastName: 'User', role },
  });
  return { id, bearer: `Bearer ${jwt.sign(id, role)}` };
}
