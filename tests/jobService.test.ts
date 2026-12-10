import { beforeEach, describe, expect, it } from 'vitest';
import prisma from '../src/database/prisma.js';
import JobService from '../src/staff/services/JobService.js';
import { resetTestDb } from './helpers/db.js';

const MISSING_ID = '00000000-0000-0000-0000-000000000000';
const sales = () => JobService.create({ name: 'Sales', permissions: ['customers:read'] });

beforeEach(async () => {
  await resetTestDb();
});

describe('JobService', () => {
  it('creates a job with a null description by default', async () => {
    const job = await JobService.create({ name: 'Sales', permissions: ['customers:read'] });
    expect(job).toMatchObject({
      name: 'Sales',
      description: null,
      permissions: ['customers:read'],
    });
  });

  it('409s on a name taken in any letter case', async () => {
    await JobService.create({ name: 'Sales', permissions: ['customers:read'] });
    await expect(
      JobService.create({ name: 'SALES', permissions: ['customers:read'] }),
    ).rejects.toMatchObject({ statusCode: 409, message: 'A job with this name already exists' });
  });

  it('lists jobs alphabetically, a page at a time, filtered by name', async () => {
    for (const name of ['Sales', 'Marketer', 'Customer Support'])
      await JobService.create({ name, permissions: ['customers:read'] });

    const page1 = await JobService.list({ page: 1, limit: 2 });
    expect(page1.items.map((j) => j.name)).toEqual(['Customer Support', 'Marketer']);
    expect(page1.pagination).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });

    const found = await JobService.list({ page: 1, limit: 10, search: 'sup' });
    expect(found.items.map((j) => j.name)).toEqual(['Customer Support']);
  });

  it('hides stored permissions that are no longer in the catalogue', async () => {
    await prisma.job.create({ data: { name: 'Old', permissions: ['customers:read', 'gone:x'] } });
    const { items } = await JobService.list({ page: 1, limit: 10 });
    expect(items[0]?.permissions).toEqual(['customers:read']);
  });

  it('gets a job by id and 404s when missing', async () => {
    const job = await sales();
    expect(await JobService.getById(job.id)).toMatchObject({ name: 'Sales' });
    await expect(JobService.getById(MISSING_ID)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('updates only the fields given, and null clears the description', async () => {
    const job = await JobService.create({
      name: 'Sales',
      description: 'Sells',
      permissions: ['customers:read'],
    });
    const updated = await JobService.update(job.id, {
      description: null,
      permissions: ['products:write'],
    });
    expect(updated).toMatchObject({
      name: 'Sales',
      description: null,
      permissions: ['products:write'],
    });
  });

  it('409s when renaming to a taken name and 404s on a missing job', async () => {
    await sales();
    const other = await JobService.create({ name: 'Marketer', permissions: ['products:write'] });
    await expect(JobService.update(other.id, { name: 'sales' })).rejects.toMatchObject({
      statusCode: 409,
    });
    await expect(JobService.update(MISSING_ID, { name: 'X1' })).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it('deletes an unused job and 404s when it is already gone', async () => {
    const job = await sales();
    await JobService.remove(job.id);
    expect(await prisma.job.count()).toBe(0);
    await expect(JobService.remove(job.id)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('409s deleting a job an admin holds, and keeps it', async () => {
    const job = await sales();
    const admin = await prisma.user.create({
      data: { email: 'a@test.com', firstName: 'A', lastName: 'B', role: 'ADMIN' },
    });
    await prisma.userJob.create({ data: { userId: admin.id, jobId: job.id } });

    await expect(JobService.remove(job.id)).rejects.toMatchObject({ statusCode: 409 });
    expect(await prisma.job.count()).toBe(1);
  });
});
