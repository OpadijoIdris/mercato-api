// The fixed permission catalogue. A job is a named bundle of these; an admin can do the union of
// their jobs' permissions. Add a permission in the same PR as the endpoint it guards.
export const PERMISSIONS = ['customers:read', 'customers:write', 'products:write'] as const;

export type Permission = (typeof PERMISSIONS)[number];

const catalogue: ReadonlySet<string> = new Set(PERMISSIONS);

// Jobs store permissions as plain strings, so a permission later removed from the catalogue can
// still be in the database. Use this to drop such values when reading a job.
export function isPermission(value: string): value is Permission {
  return catalogue.has(value);
}
