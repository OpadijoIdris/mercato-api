import { beforeEach, describe, expect, it, vi } from 'vitest';
import prisma from '../src/database/prisma.js';
import type { User } from '../src/user/models/User.js';
import UserRepository from '../src/user/repository/UserRepository.js';
import UserService from '../src/user/services/UserService.js';
import passwordUtil from '../src/util/password.js';
import { signInAs } from './helpers/auth.js';
import { resetTestDb } from './helpers/db.js';

const MISSING_ID = '00000000-0000-0000-0000-000000000000';
const base = { password: 'longenough', firstName: 'Ada', lastName: 'Obi' };

beforeEach(async () => {
  await resetTestDb();
});

describe('UserService', () => {
  it('creates a user with a lowercased email, a bcrypt hash and the CUSTOMER role', async () => {
    const user = await UserService.createCustomer({ ...base, email: 'Ada@Example.COM' });
    expect(user).toMatchObject({ email: 'ada@example.com', role: 'CUSTOMER', status: 'ACTIVE' });
    expect(user).not.toHaveProperty('password');

    const row = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      omit: { password: false },
    });
    expect(row.password).toEqual(expect.any(String));
    expect(row.password).not.toBe('longenough');
    expect(await passwordUtil.compare('longenough', row.password ?? '')).toBe(true);
  });

  it('rejects a duplicate email regardless of case', async () => {
    await UserService.createCustomer({ ...base, email: 'dup@x.com' });
    await expect(UserService.createCustomer({ ...base, email: 'DUP@x.com' })).rejects.toMatchObject(
      {
        statusCode: 409,
      },
    );
  });

  it('still 409s when the pre-check is beaten by a concurrent write (DB constraint)', async () => {
    await UserService.createCustomer({ ...base, email: 'race@x.com' });
    // Simulate losing the race: the pre-check sees no user, so only the unique index can stop it.
    const spy = vi.spyOn(UserRepository, 'findByEmail').mockResolvedValue(null);
    try {
      await expect(
        UserService.createCustomer({ ...base, email: 'race@x.com' }),
      ).rejects.toMatchObject({
        statusCode: 409,
      });
      const other = await UserService.createCustomer({ ...base, email: 'other@x.com' });
      await expect(
        UserService.updateCustomer(other.id, { email: 'race@x.com' }),
      ).rejects.toMatchObject({
        statusCode: 409,
      });
    } finally {
      spy.mockRestore();
    }
  });

  it('lets exactly one of several simultaneous sign-ups with the same email succeed', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () => UserService.createCustomer({ ...base, email: 'same@x.com' })),
    );
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    for (const r of rejected) expect(r.reason).toMatchObject({ statusCode: 409 });
    expect(await prisma.user.count({ where: { email: 'same@x.com' } })).toBe(1);
  });

  it('paginates newest first and reports totals', async () => {
    for (const n of [1, 2, 3]) await UserService.createCustomer({ ...base, email: `u${n}@x.com` });
    const page1 = await UserService.listCustomers({ page: 1, limit: 2 });
    expect(page1.items.map((u) => u.email)).toEqual(['u3@x.com', 'u2@x.com']);
    expect(page1.pagination).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });

    const page2 = await UserService.listCustomers({ page: 2, limit: 2 });
    expect(page2.items.map((u) => u.email)).toEqual(['u1@x.com']);
  });

  it('filters by case-insensitive search', async () => {
    await UserService.createCustomer({ ...base, email: 'one@x.com', firstName: 'Grace' });
    await UserService.createCustomer({ ...base, email: 'two@x.com', firstName: 'Tunde' });
    const search = await UserService.listCustomers({ page: 1, limit: 20, search: 'tUnD' });
    expect(search.items.map((u) => u.email)).toEqual(['two@x.com']);
  });

  it('updates a user, guarding email uniqueness but allowing their own email', async () => {
    const a = await UserService.createCustomer({ ...base, email: 'a@x.com' });
    await UserService.createCustomer({ ...base, email: 'b@x.com' });

    expect(
      await UserService.updateCustomer(a.id, { firstName: 'New', email: 'A@x.com' }),
    ).toMatchObject({
      firstName: 'New',
      email: 'a@x.com',
    });
    await expect(UserService.updateCustomer(a.id, { email: 'b@x.com' })).rejects.toMatchObject({
      statusCode: 409,
    });
    await expect(UserService.updateCustomer(MISSING_ID, { firstName: 'X' })).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it('cannot update a staff account even if the service check is bypassed', async () => {
    const admin = await signInAs('ADMIN');
    const spy = vi.spyOn(UserRepository, 'findCustomer').mockResolvedValue({} as User);
    try {
      await expect(UserService.updateCustomer(admin.id, { lastName: 'X' })).rejects.toMatchObject({
        code: 'P2025',
      });
    } finally {
      spy.mockRestore();
    }
    expect((await UserRepository.findById(admin.id))?.lastName).toBe('User');
  });
});
