import { beforeEach, describe, expect, it } from 'vitest';
import prisma from '../src/database/prisma.js';
import JobService from '../src/staff/services/JobService.js';
import { resetTestDb } from './helpers/db.js';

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
});
