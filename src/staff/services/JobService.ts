import { isPermission } from '../../auth/constants/Permissions.js';
import { ForeignKeyConstraintError, UniqueConstraintError } from '../../database/errors.js';
import AppError from '../../util/AppError.js';
import { paginate, type Paginated } from '../../util/pagination.js';
import type { CreateJobInput, Job, JobRow, ListJobsQuery, UpdateJobInput } from '../models/Job.js';
import JobRepository from '../repository/JobRepository.js';

// A permission later removed from the catalogue can still be stored on a job; it grants nothing,
// so it isn't shown either.
const toJob = (row: JobRow): Job => ({ ...row, permissions: row.permissions.filter(isPermission) });

async function list(query: ListJobsQuery): Promise<Paginated<Job>> {
  const { items, total } = await JobRepository.list(query);
  return paginate(items.map(toJob), total, query);
}

async function guardNameConflict(write: () => Promise<JobRow>): Promise<Job> {
  try {
    return toJob(await write());
  } catch (e) {
    if (e instanceof UniqueConstraintError) {
      throw new AppError(409, 'A job with this name already exists');
    }
    throw e;
  }
}

const notFound = (): AppError => new AppError(404, 'Job not found');

async function getById(id: string): Promise<Job> {
  const row = await JobRepository.findById(id);
  if (!row) throw notFound();
  return toJob(row);
}

const create = (input: CreateJobInput): Promise<Job> =>
  guardNameConflict(() => JobRepository.create(input));

// Admins holding the job get the new permissions on their next request (`authenticate` reads
// them from the database every time).
async function update(id: string, input: UpdateJobInput): Promise<Job> {
  await getById(id);
  return guardNameConflict(() => JobRepository.update(id, input));
}

async function remove(id: string): Promise<void> {
  let deleted: number;
  try {
    deleted = await JobRepository.remove(id);
  } catch (e) {
    if (e instanceof ForeignKeyConstraintError) {
      throw new AppError(409, 'This job is assigned to admins. Reassign them first');
    }
    throw e;
  }
  if (deleted === 0) throw notFound();
}

export default { list, getById, create, update, remove };
