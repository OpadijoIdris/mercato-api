import { UniqueConstraintError } from '../../database/errors.js';
import { Role } from '../../user/constants/Roles.js';
import type { CreateUserInput } from '../../user/models/User.js';
import UserRepository from '../../user/repository/UserRepository.js';
import UserService from '../../user/services/UserService.js';
import AppError from '../../util/AppError.js';
import passwordUtil from '../../util/password.js';

// Creates the super admin if there is none. An existing one is never changed, so an outdated .env
// can't overwrite a newer password. An email that belongs to someone else is refused rather than
// promoted. The database allows only one SUPER_ADMIN, so parallel runs can't create two.
async function ensure(input: CreateUserInput): Promise<'created' | 'exists'> {
  if (await UserRepository.findSuperAdmin()) return 'exists';
  const password = await passwordUtil.hash(input.password);
  const email = UserService.normalizeEmail(input.email);
  try {
    await UserRepository.create({ ...input, email, password, role: Role.SUPER_ADMIN });
    return 'created';
  } catch (e) {
    if (!(e instanceof UniqueConstraintError)) throw e;
    if (await UserRepository.findSuperAdmin()) return 'exists';
    throw new AppError(409, 'SUPER_ADMIN_EMAIL already belongs to another account');
  }
}

export default { ensure };
