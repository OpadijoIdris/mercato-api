import { Role } from '../../database/generated/enums.js';

export { Role };
export const ROLES = Object.values(Role);

// Roles an API caller may set on a user. SUPER_ADMIN is deliberately absent: the only super
// admin is created by the seed script, never through a request.
export const ASSIGNABLE_ROLES = [Role.CUSTOMER, Role.ADMIN] as const;
