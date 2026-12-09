import { isPermission } from '../../auth/constants/Permissions.js';
import { UniqueConstraintError } from '../../database/errors.js';
import AppError from '../../util/AppError.js';
import { paginate, type Paginated } from '../../util/pagination.js';
import type { CreateJobInput, Job, JobRow, ListJobsQuery } from '../models/Job.js';
import JobRepository from '../repository/JobRepository.js';

// A permission later removed from the catalogue can still be stored on a job; it grants nothing,
// so it isn't shown either.
const toJob = (row: JobRow): Job => ({ ...row, permissions: row.permissions.filter(isPermission) });

async function list(query: ListJobsQuery): Promise<Paginated<Job>> {
  const { items, total } = await JobRepository.list(query);
  return paginate(items.map(toJob), total, query);
}

async function create(input: CreateJobInput): Promise<Job> {
  try {
    return toJob(await JobRepository.create(input));
  } catch (e) {
    if (e instanceof UniqueConstraintError) {
      throw new AppError(409, 'A job with this name already exists');
    }
    throw e;
  }
}

export default { list, create };
