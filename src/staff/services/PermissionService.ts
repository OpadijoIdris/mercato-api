import { PERMISSIONS, isPermission, type Permission } from '../../auth/constants/Permissions.js';
import { Role } from '../../user/constants/Roles.js';
import type { User } from '../../user/models/User.js';
import JobRepository from '../repository/JobRepository.js';

// What a user may do: everything for the super admin, the union of their jobs' permissions for an
// admin, nothing for a customer. Read from the database each time, so a job change or a removed
// job applies on the admin's next request.
async function forUser(user: Pick<User, 'id' | 'role'>): Promise<Permission[]> {
  if (user.role === Role.SUPER_ADMIN) return [...PERMISSIONS];
  if (user.role !== Role.ADMIN) return [];
  const lists = await JobRepository.permissionsOf(user.id);
  // Values no longer in the catalogue grant nothing.
  return [...new Set(lists.flat())].filter(isPermission).sort();
}

export default { forUser };
