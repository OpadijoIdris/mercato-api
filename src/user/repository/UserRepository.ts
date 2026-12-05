import prisma from '../../database/prisma.js';
import { withUniqueGuard } from '../../database/errors.js';
import type { Tx } from '../../database/transaction.js';
import { omitUndefined } from '../../database/omitUndefined.js';
import type { Prisma } from '../../database/generated/client.js';
import { Role } from '../constants/Roles.js';
import { toSkipTake } from '../../util/pagination.js';
import type {
  CreateUserInput,
  ListCustomersQuery,
  ListUsersQuery,
  UpdateCustomerInput,
  UpdateUserInput,
  User,
  UserCredentials,
} from '../models/User.js';

function buildWhere(filter: Pick<ListUsersQuery, 'role' | 'search'>): Prisma.UserWhereInput {
  const where: Prisma.UserWhereInput = {};
  if (filter.role) where.role = filter.role;
  if (filter.search) {
    const contains = { contains: filter.search, mode: 'insensitive' as const };
    where.OR = [{ email: contains }, { firstName: contains }, { lastName: contains }];
  }
  return where;
}

const findById = (id: string, tx: Tx = prisma): Promise<User | null> =>
  tx.user.findUnique({ where: { id } });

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

// Returns one page of users plus the total matching count, read in a single transaction.
async function list(query: ListUsersQuery): Promise<{ items: User[]; total: number }> {
  const where = buildWhere(query);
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

// Both throw UniqueConstraintError if the email is already taken (users_email_key).
const create = (values: CreateUserInput): Promise<User> =>
  withUniqueGuard(() => prisma.user.create({ data: omitUndefined(values) }));

const update = (id: string, values: UpdateUserInput): Promise<User> =>
  withUniqueGuard(() => prisma.user.update({ where: { id }, data: omitUndefined(values) }));

const remove = async (id: string): Promise<void> => {
  await prisma.user.delete({ where: { id } });
};

function customerWhere(filter: Pick<ListCustomersQuery, 'search'>): Prisma.UserWhereInput {
  const where: Prisma.UserWhereInput = { role: Role.CUSTOMER };
  if (filter.search) {
    const contains = { contains: filter.search, mode: 'insensitive' as const };
    where.OR = [{ email: contains }, { firstName: contains }, { lastName: contains }];
  }
  return where;
}

const findCustomer = (id: string): Promise<User | null> =>
  prisma.user.findFirst({ where: { id, role: Role.CUSTOMER } });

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

// The role in the filter keeps staff accounts out of reach even if a caller skips its own check.
const updateCustomer = (id: string, values: UpdateCustomerInput): Promise<User> =>
  withUniqueGuard(() =>
    prisma.user.update({ where: { id, role: Role.CUSTOMER }, data: omitUndefined(values) }),
  );

export default {
  findCustomer,
  listCustomers,
  updateCustomer,
  findById,
  findByEmail,
  findCredentials,
  recordLogin,
  list,
  create,
  update,
  remove,
};
