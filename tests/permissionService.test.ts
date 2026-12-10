import type { Request, Response } from 'express';
import { beforeEach, describe, expect, it } from 'vitest';
import { PERMISSIONS } from '../src/auth/constants/Permissions.js';
import prisma from '../src/database/prisma.js';
import { requirePermission } from '../src/middleware/auth.js';
import PermissionService from '../src/staff/services/PermissionService.js';
import type { Role } from '../src/user/constants/Roles.js';
import { signInAs } from './helpers/auth.js';
import { resetTestDb } from './helpers/db.js';

const forUser = (id: string, role: Role) => PermissionService.forUser({ id, role });

beforeEach(async () => {
  await resetTestDb();
});

describe('PermissionService.forUser', () => {
  it('gives the super admin the whole catalogue and a customer nothing', async () => {
    const root = await signInAs('SUPER_ADMIN');
    const customer = await signInAs('CUSTOMER');
    expect(await forUser(root.id, 'SUPER_ADMIN')).toEqual([...PERMISSIONS]);
    expect(await forUser(customer.id, 'CUSTOMER')).toEqual([]);
  });

  it("unions an admin's jobs, without duplicates or retired permissions", async () => {
    const admin = await signInAs('ADMIN', ['customers:read', 'products:write']);
    const extra = await prisma.job.create({
      data: { name: 'Extra', permissions: ['customers:read', 'customers:write', 'retired:x'] },
    });
    await prisma.userJob.create({ data: { userId: admin.id, jobId: extra.id } });

    expect(await forUser(admin.id, 'ADMIN')).toEqual([
      'customers:read',
      'customers:write',
      'products:write',
    ]);
  });

  it('reflects a job change at once', async () => {
    const admin = await signInAs('ADMIN', ['customers:read']);
    await prisma.job.updateMany({ data: { permissions: ['products:write'] } });
    expect(await forUser(admin.id, 'ADMIN')).toEqual(['products:write']);
  });
});

describe('requirePermission', () => {
  // 200 = the guard called next().
  async function outcome(id: string, role: Role): Promise<number> {
    let passed = false;
    try {
      const req = { user: { id, role } } as unknown as Request;
      await requirePermission('customers:write')(req, {} as Response, () => (passed = true));
    } catch (e) {
      return (e as { statusCode: number }).statusCode;
    }
    return passed ? 200 : -1;
  }

  it('lets in only holders of the permission, and the super admin', async () => {
    const writer = await signInAs('ADMIN', ['customers:write']);
    const reader = await signInAs('ADMIN', ['customers:read']);
    const root = await signInAs('SUPER_ADMIN');
    expect(await outcome(writer.id, 'ADMIN')).toBe(200);
    expect(await outcome(reader.id, 'ADMIN')).toBe(403);
    expect(await outcome(root.id, 'SUPER_ADMIN')).toBe(200);
  });
});
