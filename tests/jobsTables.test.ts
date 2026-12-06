import { beforeEach, describe, expect, it } from 'vitest';
import prisma from '../src/database/prisma.js';
import { resetTestDb } from './helpers/db.js';

// Guarantees the database itself enforces, whatever the service layer does.
const createJob = (name: string) =>
  prisma.job.create({ data: { name, permissions: ['customers:read'] } });

const createAdmin = () =>
  prisma.user.create({
    data: { email: 'admin@test.com', firstName: 'A', lastName: 'B', role: 'ADMIN' },
  });

beforeEach(async () => {
  await resetTestDb();
});

describe('jobs tables', () => {
  it('rejects a job name that differs only in case', async () => {
    await createJob('Sales');
    await expect(createJob('sales')).rejects.toMatchObject({ code: 'P2002' });
  });

  it('refuses to delete a job an admin holds', async () => {
    const job = await createJob('Sales');
    const admin = await createAdmin();
    await prisma.userJob.create({ data: { userId: admin.id, jobId: job.id } });

    await expect(prisma.job.delete({ where: { id: job.id } })).rejects.toMatchObject({
      code: 'P2003',
    });
    expect(await prisma.job.count()).toBe(1);
  });

  it('removes job links when the admin is deleted', async () => {
    const job = await createJob('Sales');
    const admin = await createAdmin();
    await prisma.userJob.create({ data: { userId: admin.id, jobId: job.id } });

    await prisma.user.delete({ where: { id: admin.id } });
    expect(await prisma.userJob.count()).toBe(0);
  });
});
