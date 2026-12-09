import { beforeEach, describe, expect, it } from 'vitest';
import config from '../src/config/env.js';
import prisma from '../src/database/prisma.js';
import AdminService from '../src/staff/services/AdminService.js';
import JobService from '../src/staff/services/JobService.js';
import secretKey from '../src/util/secretKey.js';
import { resetTestDb } from './helpers/db.js';

const MISSING_ID = '00000000-0000-0000-0000-000000000000';
let jobIds: string[];

const input = (overrides: object = {}) => ({
  firstName: 'Ada',
  lastName: 'Admin',
  email: ' Ada@Store.com ',
  jobIds,
  ...overrides,
});

beforeEach(async () => {
  await resetTestDb();
  const sales = await JobService.create({ name: 'Sales', permissions: ['customers:read'] });
  const support = await JobService.create({ name: 'Support', permissions: ['customers:write'] });
  jobIds = [sales.id, support.id];
});

describe('AdminService.create', () => {
  it('creates a pending admin with no password, their jobs and a one-time key', async () => {
    const before = Date.now();
    const { admin, secretKey: key, secretKeyExpiresAt } = await AdminService.create(input());

    expect(admin).toMatchObject({
      email: 'ada@store.com',
      role: 'ADMIN',
      status: 'PENDING_ACTIVATION',
    });
    expect(admin.jobs.map((j) => j.name).sort()).toEqual(['Sales', 'Support']);
    expect(admin).not.toHaveProperty('password');
    expect(key).toMatch(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){3}$/);

    const ttl = config.activationKeyTtlHours * 3_600_000;
    expect(secretKeyExpiresAt.getTime()).toBeGreaterThanOrEqual(before + ttl);
    expect(secretKeyExpiresAt.getTime()).toBeLessThanOrEqual(Date.now() + ttl);

    const row = await prisma.user.findUnique({
      where: { id: admin.id },
      omit: { password: false },
    });
    expect(row?.password).toBeNull();
  });

  it('stores only the hash of the key', async () => {
    const { admin, secretKey: key } = await AdminService.create(input());
    const keys = await prisma.activationKey.findMany({ where: { userId: admin.id } });
    expect(keys).toHaveLength(1);
    expect(keys[0]?.keyHash).toBe(secretKey.hash(key));
    expect(keys[0]?.usedAt).toBeNull();
  });

  it('409s on an email already in use, in any letter case', async () => {
    await AdminService.create(input());
    await expect(AdminService.create(input({ email: 'ADA@store.com' }))).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it('400s on an unknown job and creates nothing', async () => {
    await expect(
      AdminService.create(input({ jobIds: [jobIds[0], MISSING_ID] })),
    ).rejects.toMatchObject({ statusCode: 400, message: 'jobIds: unknown job' });
    expect(await prisma.user.count()).toBe(0);
    expect(await prisma.activationKey.count()).toBe(0);
  });
});
