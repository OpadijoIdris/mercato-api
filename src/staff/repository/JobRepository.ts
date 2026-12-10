import prisma from '../../database/prisma.js';
import type { Prisma } from '../../database/generated/client.js';
import { withForeignKeyGuard, withUniqueGuard } from '../../database/errors.js';
import { omitUndefined } from '../../database/omitUndefined.js';
import { toSkipTake } from '../../util/pagination.js';
import type { CreateJobInput, JobRow, ListJobsQuery, UpdateJobInput } from '../models/Job.js';

function buildWhere(filter: Pick<ListJobsQuery, 'search'>): Prisma.JobWhereInput {
  return filter.search ? { name: { contains: filter.search, mode: 'insensitive' } } : {};
}

// One page of jobs, alphabetical, plus the total matching count, read in one transaction.
async function list(query: ListJobsQuery): Promise<{ items: JobRow[]; total: number }> {
  const where = buildWhere(query);
  const [items, total] = await prisma.$transaction([
    prisma.job.findMany({ where, orderBy: [{ name: 'asc' }, { id: 'asc' }], ...toSkipTake(query) }),
    prisma.job.count({ where }),
  ]);
  return { items, total };
}

// Throws UniqueConstraintError when the name is taken (in any letter case).
const create = (values: CreateJobInput): Promise<JobRow> =>
  withUniqueGuard(() => prisma.job.create({ data: omitUndefined(values) }));

const findById = (id: string): Promise<JobRow | null> => prisma.job.findUnique({ where: { id } });

// Throws UniqueConstraintError when the new name is taken (in any letter case).
const update = (id: string, values: UpdateJobInput): Promise<JobRow> =>
  withUniqueGuard(() => prisma.job.update({ where: { id }, data: omitUndefined(values) }));

// Returns how many rows were deleted (0 = no such job). Throws ForeignKeyConstraintError while an
// admin holds the job: the database refuses the delete atomically, so an assignment made at the
// same moment can't slip past a separate "is anyone using it?" check.
async function remove(id: string): Promise<number> {
  const { count } = await withForeignKeyGuard(() => prisma.job.deleteMany({ where: { id } }));
  return count;
}

// The permission lists of every job the user holds.
async function permissionsOf(userId: string): Promise<string[][]> {
  const jobs = await prisma.job.findMany({
    where: { admins: { some: { userId } } },
    select: { permissions: true },
  });
  return jobs.map((j) => j.permissions);
}

export default { list, findById, create, update, remove, permissionsOf };
