import config from '../../config/env.js';
import { ForeignKeyConstraintError, UniqueConstraintError } from '../../database/errors.js';
import UserService from '../../user/services/UserService.js';
import AppError from '../../util/AppError.js';
import secretKey from '../../util/secretKey.js';
import type { CreateAdminInput, IssuedAdmin } from '../models/Admin.js';
import AdminRepository from '../repository/AdminRepository.js';

const HOUR_MS = 60 * 60 * 1000;

// Creates a PENDING_ACTIVATION admin with no password and returns a one-time secret key. The
// super admin hands the key over; the admin uses it to set their own password.
async function create(input: CreateAdminInput): Promise<IssuedAdmin> {
  const key = secretKey.generate();
  const expiresAt = new Date(Date.now() + config.activationKeyTtlHours * HOUR_MS);
  try {
    const admin = await AdminRepository.create({
      firstName: input.firstName,
      lastName: input.lastName,
      email: UserService.normalizeEmail(input.email),
      jobIds: input.jobIds,
      keyHash: secretKey.hash(key),
      keyExpiresAt: expiresAt,
    });
    return { admin, secretKey: key, secretKeyExpiresAt: expiresAt };
  } catch (e) {
    if (e instanceof UniqueConstraintError) {
      throw new AppError(409, 'A user with this email already exists');
    }
    if (e instanceof ForeignKeyConstraintError) throw new AppError(400, 'jobIds: unknown job');
    throw e;
  }
}

export default { create };
