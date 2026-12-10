import ActivationKeyRepository from '../../auth/repository/ActivationKeyRepository.js';
import RefreshTokenRepository from '../../auth/repository/RefreshTokenRepository.js';
import config from '../../config/env.js';
import { ForeignKeyConstraintError, UniqueConstraintError } from '../../database/errors.js';
import { withUserLock, type Tx } from '../../database/transaction.js';
import { UserStatus } from '../../user/constants/UserStatus.js';
import UserService from '../../user/services/UserService.js';
import AppError from '../../util/AppError.js';
import secretKey from '../../util/secretKey.js';
import { paginate, type Paginated } from '../../util/pagination.js';
import type { Admin, CreateAdminInput, IssuedAdmin, ListAdminsQuery } from '../models/Admin.js';
import { MAX_JOBS, MIN_JOBS } from '../schemas/AdminSchema.js';
import AdminRepository from '../repository/AdminRepository.js';

const HOUR_MS = 60 * 60 * 1000;

const notFound = (): AppError => new AppError(404, 'Admin not found');
const unknownJob = (): AppError => new AppError(400, 'jobIds: unknown job');

// Creates a PENDING_ACTIVATION admin with no password and returns a one-time secret key. The
// super admin hands the key over; the admin uses it to set their own password.
// A fresh one-time key: the raw value for the response, the hash for the database.
function newKey(): { key: string; keyHash: string; expiresAt: Date } {
  const key = secretKey.generate();
  return {
    key,
    keyHash: secretKey.hash(key),
    expiresAt: new Date(Date.now() + config.activationKeyTtlHours * HOUR_MS),
  };
}

async function create(input: CreateAdminInput): Promise<IssuedAdmin> {
  const { key, keyHash, expiresAt } = newKey();
  try {
    const admin = await AdminRepository.create({
      firstName: input.firstName,
      lastName: input.lastName,
      email: UserService.normalizeEmail(input.email),
      jobIds: input.jobIds,
      keyHash,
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
      return reload(id, tx);
    });
  } catch (e) {
    if (e instanceof ForeignKeyConstraintError) throw unknownJob();
    throw e;
  }
}

// The admin as stored now, read inside the same transaction as the change.
async function reload(id: string, tx: Tx): Promise<Admin> {
  const admin = await AdminRepository.findById(id, tx);
  if (!admin) throw notFound();
  return admin;
}

// Status changes run under the admin's row lock, so the status check and the write can't be
// split by a concurrent change (e.g. a deactivate racing a reset-key).

// Blocks the admin at once: `authenticate` and refresh both check the status on every request,
// and their sessions and any unused key are revoked so nothing issued earlier still works.
async function deactivate(id: string): Promise<Admin> {
  return withUserLock(id, async (tx) => {
    const admin = await AdminRepository.findById(id, tx);
    if (!admin) throw notFound();
    if (admin.status === UserStatus.DEACTIVATED) {
      throw new AppError(409, 'Admin is already deactivated');
    }
    await AdminRepository.setStatus(id, UserStatus.DEACTIVATED, tx);
    await RefreshTokenRepository.revokeAllForUser(id, tx);
    await ActivationKeyRepository.invalidateUnused(id, tx);
    return reload(id, tx);
  });
}

// Back to ACTIVE, or to PENDING_ACTIVATION if they never set a password. Their old key was
// revoked on deactivation, so a pending admin then needs a new one (reset-key).
async function reactivate(id: string): Promise<Admin> {
  return withUserLock(id, async (tx) => {
    const admin = await AdminRepository.findById(id, tx);
    if (!admin) throw notFound();
    if (admin.status !== UserStatus.DEACTIVATED) {
      throw new AppError(409, 'Admin is not deactivated');
    }
    const status = (await AdminRepository.hasPassword(id, tx))
      ? UserStatus.ACTIVE
      : UserStatus.PENDING_ACTIVATION;
    await AdminRepository.setStatus(id, status, tx);
    return reload(id, tx);
  });
}

// How the super admin resets an admin's password without ever knowing it: the password is
// cleared, every session ends, older keys stop working, and the admin re-activates with the new
// key. Also replaces a lost or expired key for an admin who never activated.
async function resetKey(id: string): Promise<IssuedAdmin> {
  return withUserLock(id, async (tx) => {
    const admin = await AdminRepository.findById(id, tx);
    if (!admin) throw notFound();
    if (admin.status === UserStatus.DEACTIVATED) {
      throw new AppError(409, 'Admin is deactivated. Reactivate them first');
    }
    const { key, keyHash, expiresAt } = newKey();
    await AdminRepository.clearPassword(id, tx);
    await RefreshTokenRepository.revokeAllForUser(id, tx);
    await ActivationKeyRepository.invalidateUnused(id, tx);
    await ActivationKeyRepository.create({ userId: id, keyHash, expiresAt }, tx);
    return { admin: await reload(id, tx), secretKey: key, secretKeyExpiresAt: expiresAt };
  });
}

async function list(query: ListAdminsQuery): Promise<Paginated<Admin>> {
  const { items, total } = await AdminRepository.list(query);
  return paginate(items, total, query);
}

const getById = async (id: string): Promise<Admin> => {
  const admin = await AdminRepository.findById(id);
  if (!admin) throw notFound();
  return admin;
};

// A hard delete: their sessions, keys and job links go with them. When orders or audit records
// start referencing staff, this becomes a soft delete.
async function remove(id: string): Promise<void> {
  if ((await AdminRepository.remove(id)) === 0) throw notFound();
}

export default { list, getById, create, replaceJobs, deactivate, reactivate, resetKey, remove };
