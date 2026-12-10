import type { Job as JobRow } from '../../database/generated/client.js';
import type { Permission } from '../../auth/constants/Permissions.js';

export type { JobRow };

// A job as the API returns it: permissions narrowed to the catalogue.
export type Job = Omit<JobRow, 'permissions'> & { permissions: Permission[] };

export type { CreateJobInput, ListJobsQuery, UpdateJobInput } from '../schemas/JobSchema.js';
