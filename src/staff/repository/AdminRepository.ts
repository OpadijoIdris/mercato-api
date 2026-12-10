import prisma from '../../database/prisma.js';
import { withForeignKeyGuard, withUniqueGuard } from '../../database/errors.js';
import { Role } from '../../user/constants/Roles.js';
import { UserStatus } from '../../user/constants/UserStatus.js';
import type { Admin, NewAdmin } from '../models/Admin.js';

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

export default { create };
