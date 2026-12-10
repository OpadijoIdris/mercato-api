import prisma from '../../database/prisma.js';
import { withForeignKeyGuard, withUniqueGuard } from '../../database/errors.js';
import type { Prisma } from '../../database/generated/client.js';
import type { Tx } from '../../database/transaction.js';
import { Role } from '../../user/constants/Roles.js';
import { UserStatus } from '../../user/constants/UserStatus.js';
import { toSkipTake } from '../../util/pagination.js';
import type { Admin, ListAdminsQuery, NewAdmin } from '../models/Admin.js';

const withJobs = { jobs: { select: { job: { select: { id: true, name: true } } } } } as const;

type AdminRow = Omit<Admin, 'jobs'> & { jobs: { job: Admin['jobs'][number] }[] };

const toAdmin = ({ jobs, ...user }: AdminRow): Admin => ({ ...user, jobs: jobs.map((j) => j.job) });

// One nested write, so the user, their job links and their key are created together or not at
// all. Throws UniqueConstraintError when the email is taken, and ForeignKeyConstraintError when a
// job id doesn't exist, including a job deleted while this request was running.
async function create(values: NewAdmin): Promise<Admin> {
  const row = await withUniqueGuard(() =>
    withForeignKeyGuard(() =>
      prisma.user.create({
        data: {
          firstName: values.firstName,
          lastName: values.lastName,
          email: values.email,
          role: Role.ADMIN,
          status: UserStatus.PENDING_ACTIVATION,
          jobs: { create: values.jobIds.map((jobId) => ({ jobId })) },
          activationKeys: { create: { keyHash: values.keyHash, expiresAt: values.keyExpiresAt } },
        },
        include: withJobs,
      }),
    ),
  );
  return toAdmin(row);
}

// Only ADMIN rows: a customer's or the super admin's id finds nothing.
async function findById(id: string, tx: Tx = prisma): Promise<Admin | null> {
  const row = await tx.user.findFirst({ where: { id, role: Role.ADMIN }, include: withJobs });
  return row ? toAdmin(row) : null;
}

// Swaps the admin's whole job set. Run inside withUserLock so concurrent replaces happen one at a
// time. Throws ForeignKeyConstraintError when a job id doesn't exist (or was just deleted).
async function replaceJobs(id: string, jobIds: string[], tx: Tx): Promise<number> {
  await tx.userJob.deleteMany({ where: { userId: id } });
  await withForeignKeyGuard(() =>
    tx.userJob.createMany({ data: jobIds.map((jobId) => ({ userId: id, jobId })) }),
  );
  return tx.userJob.count({ where: { userId: id } });
}

const setStatus = async (id: string, status: UserStatus, tx: Tx): Promise<void> => {
  await tx.user.update({ where: { id, role: Role.ADMIN }, data: { status } });
};

// Whether the admin has ever set a password. The hash itself never leaves this function.
async function hasPassword(id: string, tx: Tx): Promise<boolean> {
  const row = await tx.user.findUnique({ where: { id }, select: { password: true } });
  return row?.password != null;
}

// Back to "must activate": no password, PENDING_ACTIVATION.
const clearPassword = async (id: string, tx: Tx): Promise<void> => {
  await tx.user.update({
    where: { id, role: Role.ADMIN },
    data: { password: null, status: UserStatus.PENDING_ACTIVATION },
  });
};

function adminWhere(filter: Pick<ListAdminsQuery, 'search' | 'status'>): Prisma.UserWhereInput {
  const where: Prisma.UserWhereInput = { role: Role.ADMIN };
  if (filter.status) where.status = filter.status;
  if (filter.search) {
    const contains = { contains: filter.search, mode: 'insensitive' as const };
    where.OR = [{ email: contains }, { firstName: contains }, { lastName: contains }];
  }
  return where;
}

// One page of admins with their jobs, newest first, plus the total, read in one transaction.
async function list(query: ListAdminsQuery): Promise<{ items: Admin[]; total: number }> {
  const where = adminWhere(query);
  const [rows, total] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      include: withJobs,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      ...toSkipTake(query),
    }),
    prisma.user.count({ where }),
  ]);
  return { items: rows.map(toAdmin), total };
}

// Returns how many rows were deleted (0 = no such admin). The role filter means a customer or the
// super admin can never be deleted here. Sessions, keys and job links cascade.
async function remove(id: string): Promise<number> {
  const { count } = await prisma.user.deleteMany({ where: { id, role: Role.ADMIN } });
  return count;
}

export default {
  create,
  findById,
  list,
  replaceJobs,
  setStatus,
  hasPassword,
  clearPassword,
  remove,
};
