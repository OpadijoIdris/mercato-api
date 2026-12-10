import { z } from 'zod';
import { USER_STATUSES } from '../../user/constants/UserStatus.js';
import { email, name } from '../../user/schemas/UserSchema.js';
import { pageQueryShape } from '../../util/pagination.js';
import { optionalText } from '../../util/validate.js';

export const MIN_JOBS = 1;
export const MAX_JOBS = 5;

// Every admin holds 1-5 jobs. Duplicates are rejected rather than dropped: sending the same job
// twice is almost certainly a client bug.
export const jobIds = z
  .array(z.uuid())
  .min(MIN_JOBS)
  .max(MAX_JOBS)
  .refine((ids) => new Set(ids).size === ids.length, 'must not contain duplicates')
  .meta({ example: ['3f1c2a9e-8b4d-4c1e-9f0a-2b7d6e5c4a31'] });

// No password: the admin sets it with the one-time secret key returned on creation.
export const createAdminSchema = z.object({
  firstName: name,
  lastName: name,
  email,
  jobIds,
});
export type CreateAdminInput = z.infer<typeof createAdminSchema>;

// Replaces the whole set: send every job the admin should hold.
export const replaceAdminJobsSchema = z.object({ jobIds });
export type ReplaceAdminJobsInput = z.infer<typeof replaceAdminJobsSchema>;

export const listAdminsQuerySchema = z.object({
  ...pageQueryShape,
  // Case-insensitive match against email, first name and last name.
  search: optionalText(z.string().trim().max(100)),
  status: z.enum(USER_STATUSES).optional(),
});
export type ListAdminsQuery = z.infer<typeof listAdminsQuerySchema>;
