import { beforeEach, describe, expect, it } from 'vitest';
import AuthService from '../src/auth/services/AuthService.js';
import prisma from '../src/database/prisma.js';
import AdminService from '../src/staff/services/AdminService.js';
import JobService from '../src/staff/services/JobService.js';
import { resetTestDb } from './helpers/db.js';

const client = { ip: '127.0.0.1', userAgent: 'vitest' };
const EMAIL = 'ada@store.com';
const PASSWORD = 'a-new-password';
let adminId: string;
let key: string;

const activate = (overrides: object = {}) =>
  AuthService.activate({ email: EMAIL, secretKey: key, password: PASSWORD, ...overrides }, client);
const invalid = { statusCode: 401, message: 'Invalid or expired activation key' };

beforeEach(async () => {
  await resetTestDb();
  const job = await JobService.create({ name: 'Sales', permissions: ['customers:read'] });
  const issued = await AdminService.create({
    firstName: 'Ada',
    lastName: 'Admin',
    email: EMAIL,
    jobIds: [job.id],
  });
  adminId = issued.admin.id;
  key = issued.secretKey;
});

describe('AuthService.activate', () => {
  it('activates the admin, sets their password and signs them in', async () => {
    const result = await activate();
    expect(result.user).toMatchObject({ id: adminId, status: 'ACTIVE' });
    expect(result.accessToken).toEqual(expect.any(String));
    expect(result.refreshToken).toEqual(expect.any(String));

    const login = await AuthService.login({ email: EMAIL, password: PASSWORD }, client);
    expect(login.user.id).toBe(adminId);
  });

  it('accepts the key however it is typed, and the email in any case', async () => {
    const typed = key.toLowerCase().replaceAll('-', ' ');
    await expect(activate({ secretKey: typed, email: 'ADA@Store.com' })).resolves.toBeDefined();
  });

  it('works only once', async () => {
    await activate();
    await expect(activate({ password: 'another-password' })).rejects.toMatchObject(invalid);
  });

  it('lets only one of two concurrent activations with the same key succeed', async () => {
    const results = await Promise.allSettled([activate(), activate({ password: 'second-one' })]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await prisma.refreshToken.count({ where: { userId: adminId } })).toBe(1);
  });

  it.each([
    ['a wrong key', { secretKey: 'AAAA-AAAA-AAAA-AAAA' }],
    ['another email', { email: 'someone@store.com' }],
  ])('gives the same 401 for %s', async (_case, overrides) => {
    await expect(activate(overrides)).rejects.toMatchObject(invalid);
  });

  it('refuses an expired key', async () => {
    await prisma.activationKey.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    await expect(activate()).rejects.toMatchObject(invalid);
  });

  it('refuses a key once the admin is no longer pending', async () => {
    await prisma.user.update({ where: { id: adminId }, data: { status: 'DEACTIVATED' } });
    await expect(activate()).rejects.toMatchObject(invalid);
    const keyRow = await prisma.activationKey.findFirst({ where: { userId: adminId } });
    expect(keyRow?.usedAt).toBeNull();
  });
});
