import { z } from 'zod';
import { PERMISSIONS } from '../../auth/constants/Permissions.js';
import { pageQueryShape } from '../../util/pagination.js';
import { optionalText } from '../../util/validate.js';

// Unique case-insensitively (enforced by the database).
const name = z.string().trim().min(2).max(50).meta({ example: 'Customer Support' });
const description = optionalText(z.string().trim().max(200));
// Duplicates are dropped, so ['customers:read', 'customers:read'] stores one entry.
const permissions = z
  .array(z.enum(PERMISSIONS))
  .min(1)
  .max(50)
  .transform((list) => [...new Set(list)])
  .meta({ example: ['customers:read', 'customers:write'] });

export const createJobSchema = z.object({ name, description, permissions });
export type CreateJobInput = z.infer<typeof createJobSchema>;

// `description: null` clears it; `permissions` replaces the whole list (still at least one).
export const updateJobSchema = createJobSchema
  .partial()
  .refine((values) => Object.values(values).some((v) => v !== undefined), {
    message: 'Provide at least one field to update',
  })
  .meta({ minProperties: 1 });
export type UpdateJobInput = z.infer<typeof updateJobSchema>;

export const listJobsQuerySchema = z.object({
  ...pageQueryShape,
  // Case-insensitive match against the job name.
  search: optionalText(z.string().trim().max(50)),
});
export type ListJobsQuery = z.infer<typeof listJobsQuerySchema>;
