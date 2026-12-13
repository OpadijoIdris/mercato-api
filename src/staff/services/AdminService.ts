import config from '../../config/env.js';
import { ForeignKeyConstraintError, UniqueConstraintError } from '../../database/errors.js';
import { withUserLock } from '../../database/transaction.js';
import UserService from '../../user/services/UserService.js';
import AppError from '../../util/AppError.js';
import secretKey from '../../util/secretKey.js';
import type { Admin, CreateAdminInput, IssuedAdmin } from '../models/Admin.js';
import { MAX_JOBS, MIN_JOBS } from '../schemas/AdminSchema.js';
import AdminRepository from '../repository/AdminRepository.js';

const HOUR_MS = 60 * 60 * 1000;

const notFound = (): AppError => new AppError(404, 'Admin not found');
const unknownJob = (): AppError => new AppError(400, 'jobIds: unknown job');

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
    if (e instanceof ForeignKeyConstraintError) throw unknownJob();
    throw e;
  }
}

// Replaces the admin's jobs in one transaction while holding a lock on their row. Without the
// lock, two concurrent replaces could interleave their deletes and inserts and leave the admin
// with jobs from both requests (more than 5), or none.
async function replaceJobs(id: string, jobIds: string[]): Promise<Admin> {
  try {
    return await withUserLock(id, async (tx) => {
      if (!(await AdminRepository.findById(id, tx))) throw notFound();
      const count = await AdminRepository.replaceJobs(id, jobIds, tx);
      // The schema already allows only 1-5 distinct ids; this guards the rule at the point of
      // writing, so a future caller can't break it. Throwing rolls the replace back.
      if (count < MIN_JOBS || count > MAX_JOBS) {
        throw new AppError(400, `jobIds: an admin must hold ${MIN_JOBS}-${MAX_JOBS} jobs`);
      }
      const updated = await AdminRepository.findById(id, tx);
      if (!updated) throw notFound();
      return updated;
    });
  } catch (e) {
    if (e instanceof ForeignKeyConstraintError) throw unknownJob();
    throw e;
  }
}

export default { create, replaceJobs };
