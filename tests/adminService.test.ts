import { beforeEach, describe, expect, it } from 'vitest';
import config from '../src/config/env.js';
import prisma from '../src/database/prisma.js';
import AdminService from '../src/staff/services/AdminService.js';
import JobService from '../src/staff/services/JobService.js';
import secretKey from '../src/util/secretKey.js';
import { signInAs } from './helpers/auth.js';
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

describe('AdminService.replaceJobs', () => {
  const jobNames = (admin: { jobs: { name: string }[] }) => admin.jobs.map((j) => j.name).sort();
  const heldJobs = async (userId: string) =>
    (await prisma.userJob.findMany({ where: { userId }, select: { jobId: true } }))
      .map((j) => j.jobId)
      .sort();
  let adminId: string;
  let extraJobId: string;

  beforeEach(async () => {
    adminId = (await AdminService.create(input({ jobIds: [jobIds[0]] }))).admin.id;
    extraJobId = (await JobService.create({ name: 'Marketer', permissions: ['products:write'] }))
      .id;
  });

  it('replaces the whole job set', async () => {
    const admin = await AdminService.replaceJobs(adminId, [jobIds[1]!, extraJobId]);
    expect(jobNames(admin)).toEqual(['Marketer', 'Support']);
    expect(await heldJobs(adminId)).toEqual([jobIds[1], extraJobId].sort());
  });

  it('400s on an unknown job and keeps the old jobs', async () => {
    await expect(AdminService.replaceJobs(adminId, [extraJobId, MISSING_ID])).rejects.toMatchObject(
      { statusCode: 400, message: 'jobIds: unknown job' },
    );
    expect(await heldJobs(adminId)).toEqual([jobIds[0]]);
  });

  it('404s for a missing user, a customer and the super admin', async () => {
    const customer = await signInAs('CUSTOMER');
    const root = await signInAs('SUPER_ADMIN');
    for (const id of [MISSING_ID, customer.id, root.id]) {
      await expect(AdminService.replaceJobs(id, [extraJobId])).rejects.toMatchObject({
        statusCode: 404,
      });
    }
    expect(await prisma.userJob.count({ where: { userId: root.id } })).toBe(0);
  });

  it('applies concurrent replaces one at a time, never mixing them', async () => {
    const first = [jobIds[0]!, jobIds[1]!];
    const second = [extraJobId];
    await Promise.all([
      AdminService.replaceJobs(adminId, first),
      AdminService.replaceJobs(adminId, second),
    ]);
    const held = await heldJobs(adminId);
    expect([first.sort(), second]).toContainEqual(held);
  });
});

describe('AdminService.list', () => {
  const create = (email: string, firstName = 'Ada') =>
    AdminService.create(input({ email, firstName, jobIds: [jobIds[0]] }));

  it('lists admins only, newest first, with their jobs', async () => {
    await signInAs('CUSTOMER');
    await signInAs('SUPER_ADMIN');
    await create('first@store.com');
    await create('second@store.com');

    const page = await AdminService.list({ page: 1, limit: 10 });
    expect(page.items.map((a) => a.email)).toEqual(['second@store.com', 'first@store.com']);
    expect(page.items[0]?.jobs.map((j) => j.name)).toEqual(['Sales']);
    expect(page.pagination.total).toBe(2);
  });

  it('filters by name or email and by status', async () => {
    await create('grace@store.com', 'Grace');
    const { admin } = await create('linus@store.com', 'Linus');
    await AdminService.deactivate(admin.id);

    const bySearch = await AdminService.list({ page: 1, limit: 10, search: 'GRAC' });
    expect(bySearch.items.map((a) => a.firstName)).toEqual(['Grace']);
    const byStatus = await AdminService.list({ page: 1, limit: 10, status: 'DEACTIVATED' });
    expect(byStatus.items.map((a) => a.firstName)).toEqual(['Linus']);
  });
});

describe('AdminService.remove', () => {
  it('deletes the admin with their sessions, keys and job links', async () => {
    const { admin } = await AdminService.create(input());
    await prisma.refreshToken.create({
      data: { userId: admin.id, tokenHash: 'h', familyId: 'f', expiresAt: new Date() },
    });

    await AdminService.remove(admin.id);
    expect(await prisma.user.count({ where: { id: admin.id } })).toBe(0);
    expect(await prisma.refreshToken.count()).toBe(0);
    expect(await prisma.activationKey.count()).toBe(0);
    expect(await prisma.userJob.count()).toBe(0);
    // The jobs themselves stay.
    expect(await prisma.job.count()).toBe(2);
    await expect(AdminService.getById(admin.id)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('404s for a missing user, a customer and the super admin, deleting nothing', async () => {
    const customer = await signInAs('CUSTOMER');
    const root = await signInAs('SUPER_ADMIN');
    for (const id of [MISSING_ID, customer.id, root.id]) {
      await expect(AdminService.remove(id)).rejects.toMatchObject({ statusCode: 404 });
    }
    expect(await prisma.user.count()).toBe(2);
  });
});
