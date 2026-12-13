import { beforeEach, describe, expect, it } from 'vitest';
import AuthService from '../src/auth/services/AuthService.js';
import prisma from '../src/database/prisma.js';
import AdminService from '../src/staff/services/AdminService.js';
import JobService from '../src/staff/services/JobService.js';
import { signInAs } from './helpers/auth.js';
import { resetTestDb } from './helpers/db.js';

const client = { ip: '127.0.0.1', userAgent: 'vitest' };
const MISSING_ID = '00000000-0000-0000-0000-000000000000';
const PASSWORD = 'a-new-password';
let adminId: string;
let key: string;
let email: string;

beforeEach(async () => {
  await resetTestDb();
  const job = await JobService.create({ name: 'Sales', permissions: ['customers:read'] });
  const issued = await AdminService.create({
    firstName: 'Ada',
    lastName: 'Admin',
    email: 'ada@store.com',
    jobIds: [job.id],
  });
  adminId = issued.admin.id;
  key = issued.secretKey;
  email = issued.admin.email;
});

// Activates the admin and returns their live refresh token.
const activate = async () =>
  (await AuthService.activate({ email, secretKey: key, password: PASSWORD }, client)).refreshToken;
const liveSessions = () =>
  prisma.refreshToken.count({ where: { userId: adminId, revokedAt: null } });

describe('AdminService.deactivate', () => {
  it('blocks an active admin: sessions revoked, refresh and login refused', async () => {
    const refreshToken = await activate();
    const admin = await AdminService.deactivate(adminId);

    expect(admin.status).toBe('DEACTIVATED');
    expect(await liveSessions()).toBe(0);
    await expect(AuthService.refresh(refreshToken, client)).rejects.toMatchObject({
      statusCode: 403,
      message: 'Account not active',
    });
    await expect(AuthService.login({ email, password: PASSWORD }, client)).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it('voids the unused key of a pending admin', async () => {
    await AdminService.deactivate(adminId);
    await expect(
      AuthService.activate({ email, secretKey: key, password: PASSWORD }, client),
    ).rejects.toMatchObject({ statusCode: 401 });
  });

  it('409s when already deactivated', async () => {
    await AdminService.deactivate(adminId);
    await expect(AdminService.deactivate(adminId)).rejects.toMatchObject({ statusCode: 409 });
  });

  it('404s for a missing user, a customer and the super admin', async () => {
    const customer = await signInAs('CUSTOMER');
    const root = await signInAs('SUPER_ADMIN');
    for (const id of [MISSING_ID, customer.id, root.id]) {
      await expect(AdminService.deactivate(id)).rejects.toMatchObject({ statusCode: 404 });
      await expect(AdminService.reactivate(id)).rejects.toMatchObject({ statusCode: 404 });
    }
    expect((await prisma.user.findUnique({ where: { id: root.id } }))?.status).toBe('ACTIVE');
  });
});

describe('AdminService.reactivate', () => {
  it('restores an admin who has a password to ACTIVE, able to log in', async () => {
    await activate();
    await AdminService.deactivate(adminId);
    expect((await AdminService.reactivate(adminId)).status).toBe('ACTIVE');
    await expect(AuthService.login({ email, password: PASSWORD }, client)).resolves.toBeDefined();
  });

  it('returns an admin who never activated to PENDING_ACTIVATION', async () => {
    await AdminService.deactivate(adminId);
    expect((await AdminService.reactivate(adminId)).status).toBe('PENDING_ACTIVATION');
  });

  it('409s unless the admin is deactivated', async () => {
    await expect(AdminService.reactivate(adminId)).rejects.toMatchObject({ statusCode: 409 });
    await activate();
    await expect(AdminService.reactivate(adminId)).rejects.toMatchObject({ statusCode: 409 });
  });
});
