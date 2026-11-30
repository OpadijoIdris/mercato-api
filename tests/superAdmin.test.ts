import { beforeEach, describe, expect, it } from 'vitest';
import prisma from '../src/database/prisma.js';
import SuperAdminService from '../src/staff/services/SuperAdminService.js';
import UserService from '../src/user/services/UserService.js';
import { signInAs } from './helpers/auth.js';
import { resetTestDb } from './helpers/db.js';

const input = {
  email: 'Root@Test.com',
  password: 'longenough',
  firstName: 'Root',
  lastName: 'Admin',
};
const rows = () => prisma.user.findMany({ omit: { password: false } });

beforeEach(async () => {
  await resetTestDb();
});

describe('super admin seed', () => {
  it('creates an active super admin with a hashed password', async () => {
    expect(await SuperAdminService.ensure(input)).toBe('created');
    const [row] = await rows();
    expect(row).toMatchObject({ email: 'root@test.com', role: 'SUPER_ADMIN', status: 'ACTIVE' });
    expect(row?.password).toMatch(/^\$2/);
  });

  it('changes nothing when run again, even with different details', async () => {
    await SuperAdminService.ensure(input);
    const before = await rows();
    const again = { ...input, email: 'other@test.com', password: 'different-password' };
    expect(await SuperAdminService.ensure(again)).toBe('exists');
    expect(await rows()).toEqual(before);
  });

  it('creates exactly one when run in parallel with different emails', async () => {
    const outcomes = await Promise.all(
      [1, 2, 3].map((n) => SuperAdminService.ensure({ ...input, email: `root${n}@test.com` })),
    );
    expect(outcomes.toSorted()).toEqual(['created', 'exists', 'exists']);
    expect(await prisma.user.count()).toBe(1);
  });

  it('refuses to promote an existing account', async () => {
    const customer = await UserService.createCustomer(input);
    await expect(SuperAdminService.ensure(input)).rejects.toMatchObject({ statusCode: 409 });
    expect((await UserService.getCustomer(customer.id)).role).toBe('CUSTOMER');
  });

  it('is limited to one by the database itself, on insert and on update', async () => {
    await signInAs('SUPER_ADMIN');
    await expect(signInAs('SUPER_ADMIN')).rejects.toMatchObject({ code: 'P2002' });
    const admin = await signInAs('ADMIN');
    await expect(
      prisma.user.update({ where: { id: admin.id }, data: { role: 'SUPER_ADMIN' } }),
    ).rejects.toMatchObject({ code: 'P2002' });
    // Other roles are not limited.
    await signInAs('ADMIN');
  });
});
