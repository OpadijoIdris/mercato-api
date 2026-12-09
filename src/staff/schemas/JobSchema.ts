import { z } from 'zod';
import { PERMISSIONS } from '../../auth/constants/Permissions.js';
import { pageQueryShape } from '../../util/pagination.js';
import { optionalText } from '../../util/validate.js';

export const createJobSchema = z.object({
  // Unique case-insensitively (enforced by the database).
  name: z.string().trim().min(2).max(50).meta({ example: 'Customer Support' }),
  description: optionalText(z.string().trim().max(200)),
  // Duplicates are dropped, so ['customers:read', 'customers:read'] stores one entry.
  permissions: z
    .array(z.enum(PERMISSIONS))
    .min(1)
    .max(50)
    .transform((list) => [...new Set(list)])
    .meta({ example: ['customers:read', 'customers:write'] }),
});
export type CreateJobInput = z.infer<typeof createJobSchema>;

export const listJobsQuerySchema = z.object({
  ...pageQueryShape,
  // Case-insensitive match against the job name.
  search: optionalText(z.string().trim().max(50)),
});
export type ListJobsQuery = z.infer<typeof listJobsQuerySchema>;
