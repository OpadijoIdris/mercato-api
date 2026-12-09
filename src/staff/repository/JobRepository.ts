import prisma from '../../database/prisma.js';
import type { Prisma } from '../../database/generated/client.js';
import { withUniqueGuard } from '../../database/errors.js';
import { omitUndefined } from '../../database/omitUndefined.js';
import { toSkipTake } from '../../util/pagination.js';
import type { CreateJobInput, JobRow, ListJobsQuery } from '../models/Job.js';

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

export default { list, create };
