import prisma from '../../database/prisma.js';
import { withUniqueGuard } from '../../database/errors.js';
import type { Tx } from '../../database/transaction.js';
import { omitUndefined } from '../../database/omitUndefined.js';
import type { Prisma } from '../../database/generated/client.js';
import { Role } from '../constants/Roles.js';
import { UserStatus } from '../constants/UserStatus.js';
import { toSkipTake } from '../../util/pagination.js';
import type {
  CreateUserInput,
  ListCustomersQuery,
  UpdateCustomerInput,
  User,
  UserCredentials,
} from '../models/User.js';

function customerWhere(filter: Pick<ListCustomersQuery, 'search'>): Prisma.UserWhereInput {
  const where: Prisma.UserWhereInput = { role: Role.CUSTOMER };
  if (filter.search) {
    const contains = { contains: filter.search, mode: 'insensitive' as const };
    where.OR = [{ email: contains }, { firstName: contains }, { lastName: contains }];
  }
  return where;
}

const findById = (id: string, tx: Tx = prisma): Promise<User | null> =>
  tx.user.findUnique({ where: { id } });

const findCustomer = (id: string): Promise<User | null> =>
  prisma.user.findFirst({ where: { id, role: Role.CUSTOMER } });

const findSuperAdmin = (): Promise<User | null> =>
  prisma.user.findFirst({ where: { role: Role.SUPER_ADMIN } });

const findByEmail = (email: string): Promise<User | null> =>
  prisma.user.findUnique({ where: { email } });

// The only query that reads the password hash. For login: never return it from a service.
const findCredentials = (email: string): Promise<UserCredentials | null> =>
  prisma.user.findUnique({
    where: { email },
    select: { id: true, password: true, status: true },
  });

const recordLogin = (id: string, tx: Tx): Promise<User> =>
  tx.user.update({ where: { id }, data: { lastLoginAt: new Date() } });

// Returns one page of customers plus the total matching count, read in a single transaction.
async function listCustomers(query: ListCustomersQuery): Promise<{ items: User[]; total: number }> {
  const where = customerWhere(query);
  const [items, total] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      ...toSkipTake(query),
    }),
    prisma.user.count({ where }),
  ]);
  return { items, total };
}

// Both throw UniqueConstraintError if the email is taken (users_email_key). `create` also does for
// a second SUPER_ADMIN (users_single_super_admin).
const create = (values: CreateUserInput & { role: Role }): Promise<User> =>
  withUniqueGuard(() => prisma.user.create({ data: omitUndefined(values) }));

// The role in the filter keeps staff accounts out of reach even if a caller skips its own check.
const updateCustomer = (id: string, values: UpdateCustomerInput): Promise<User> =>
  withUniqueGuard(() =>
    prisma.user.update({ where: { id, role: Role.CUSTOMER }, data: omitUndefined(values) }),
  );

// An admin's first password, set with their activation key. The filter keeps it to pending admins
// even if a caller skips its own check.
async function activateAdmin(id: string, password: string, tx: Tx): Promise<void> {
  await tx.user.update({
    where: { id, role: Role.ADMIN, status: UserStatus.PENDING_ACTIVATION },
    data: { password, status: UserStatus.ACTIVE },
  });
}

export default {
  activateAdmin,
  findById,
  findCustomer,
  findSuperAdmin,
  findByEmail,
  findCredentials,
  recordLogin,
  listCustomers,
  create,
  updateCustomer,
};
