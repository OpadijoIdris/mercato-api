import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import app from '../src/app.js';
import TokenService from '../src/auth/services/TokenService.js';
import prisma from '../src/database/prisma.js';
import { withUserLock } from '../src/database/transaction.js';
import type { UserStatus } from '../src/user/constants/UserStatus.js';
import jwt from '../src/util/jwt.js';
import opaqueToken from '../src/util/opaqueToken.js';
import { resetTestDb } from './helpers/db.js';

const customer = {
  email: 'Jane@Example.com',
  password: 'longenough',
  firstName: 'Jane',
  lastName: 'Doe',
};
const client = { ip: null, userAgent: null };

const post = (path: string, body: object) => request(app).post(`/auth/${path}`).send(body);
const me = (token: string) => request(app).get('/auth/me').set('Authorization', `Bearer ${token}`);
const refresh = (refreshToken: string) => post('refresh', { refreshToken });
const login = (password = customer.password, email = customer.email) =>
  post('login', { email, password });

async function register() {
  const res = await post('register', customer);
  expect(res.status).toBe(201);
  return res.body.data as {
    accessToken: string;
    refreshToken: string;
    user: { id: string };
  };
}

const setStatus = (id: string, status: UserStatus) =>
  prisma.user.update({ where: { id }, data: { status } });

// Pretend a token was used `seconds` ago.
const backdateUse = (token: string, seconds: number) =>
  prisma.refreshToken.update({
    where: { tokenHash: opaqueToken.hash(token) },
    data: { revokedAt: new Date(Date.now() - seconds * 1000) },
  });

beforeEach(async () => {
  await resetTestDb();
});

describe('register', () => {
  it('logs the customer in, hides the password and forbids caching', async () => {
    const res = await post('register', customer);
    expect(res.status).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.data).toMatchObject({
      user: { email: 'jane@example.com', role: 'CUSTOMER', status: 'ACTIVE' },
      expiresIn: 900,
    });
    expect(JSON.stringify(res.body)).not.toContain('"password"');
    const current = await me(res.body.data.accessToken);
    expect(current.status).toBe(200);
    expect(current.body.data.email).toBe('jane@example.com');
  });

  it.each(['ADMIN', 'SUPER_ADMIN'])('ignores role %s', async (role) => {
    const res = await post('register', { ...customer, role });
    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe('CUSTOMER');
  });

  it('409s on a taken email and 400s on bad input', async () => {
    await register();
    expect((await post('register', { ...customer, email: 'JANE@example.com' })).status).toBe(409);
    expect((await post('register', {})).status).toBe(400);
  });

  it('lets exactly one of two simultaneous sign-ups win', async () => {
    const results = await Promise.all([post('register', customer), post('register', customer)]);
    expect(results.map((r) => r.status).toSorted()).toEqual([201, 409]);
  });

  it('rejects text Postgres cannot store and passwords bcrypt would truncate', async () => {
    expect((await post('register', { ...customer, firstName: 'a\u0000b' })).status).toBe(400);
    // 40 characters, but 80 bytes.
    expect((await post('register', { ...customer, password: 'é'.repeat(40) })).status).toBe(400);
  });

  it('stores only the hash of the refresh token', async () => {
    const { refreshToken } = await register();
    const [row] = await prisma.refreshToken.findMany();
    expect(row?.tokenHash).toBe(opaqueToken.hash(refreshToken));
    expect(JSON.stringify(row)).not.toContain(refreshToken);
  });
});

describe('login', () => {
  it('accepts any email casing and records the login time', async () => {
    await register();
    const res = await login(customer.password, 'JANE@EXAMPLE.COM');
    expect(res.status).toBe(200);
    expect(res.body.data.user.lastLoginAt).toEqual(expect.any(String));
  });

  it('answers a wrong password and an unknown email identically', async () => {
    await register();
    const wrong = await login('wrong-password');
    const unknown = await login(customer.password, 'nobody@example.com');
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  it('reveals DEACTIVATED only after a correct password', async () => {
    const { user } = await register();
    await setStatus(user.id, 'DEACTIVATED');
    expect((await login('wrong-password')).status).toBe(401);
    const res = await login();
    expect(res.status).toBe(403);
    expect(res.body.message).toBe('Account not active');
  });

  it('tells a pending account to activate', async () => {
    const { user } = await register();
    await prisma.user.update({
      where: { id: user.id },
      data: { status: 'PENDING_ACTIVATION', password: null },
    });
    const res = await login('anything');
    expect(res.status).toBe(403);
    expect(res.body.message).toContain('secret key');
  });

  it('never lets an ACTIVE account without a password log in', async () => {
    const { user } = await register();
    await prisma.user.update({ where: { id: user.id }, data: { password: null } });
    expect((await login()).status).toBe(401);
  });
});

describe('refresh', () => {
  it('rotates: the new pair works and the old token does not', async () => {
    const first = await register();
    const res = await refresh(first.refreshToken);
    expect(res.status).toBe(200);
    expect(res.body.data.refreshToken).not.toBe(first.refreshToken);
    expect((await me(res.body.data.accessToken)).status).toBe(200);
    expect((await refresh(first.refreshToken)).status).toBe(401);
  });

  it('within the grace period, a replay is refused but the session survives', async () => {
    const first = await register();
    const second = (await refresh(first.refreshToken)).body.data;
    await backdateUse(first.refreshToken, 5);
    expect((await refresh(first.refreshToken)).status).toBe(401);
    expect((await refresh(second.refreshToken)).status).toBe(200);
  });

  it('after the grace period, a replay ends that session but no other', async () => {
    const first = await register();
    const other = (await login()).body.data;
    const second = (await refresh(first.refreshToken)).body.data;
    await backdateUse(first.refreshToken, 11);
    expect((await refresh(first.refreshToken)).status).toBe(401);
    expect((await refresh(second.refreshToken)).status).toBe(401);
    expect((await refresh(other.refreshToken)).status).toBe(200);
  });

  it('lets exactly one of several simultaneous refreshes win', async () => {
    const { refreshToken } = await register();
    const results = await Promise.all([1, 2, 3, 4].map(() => refresh(refreshToken)));
    expect(results.map((r) => r.status).toSorted()).toEqual([200, 401, 401, 401]);
  });

  it('rejects unknown and expired tokens, and inactive accounts', async () => {
    const { refreshToken, user } = await register();
    expect((await refresh('unknown')).status).toBe(401);
    await setStatus(user.id, 'DEACTIVATED');
    expect((await refresh(refreshToken)).status).toBe(403);
    await setStatus(user.id, 'ACTIVE');
    await prisma.refreshToken.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await refresh(refreshToken)).status).toBe(401);
  });
});

describe('logout', () => {
  it('ends the session, even when given an already-rotated token, and can be repeated', async () => {
    const first = await register();
    const second = (await refresh(first.refreshToken)).body.data;
    const other = (await login()).body.data;
    expect((await post('logout', { refreshToken: first.refreshToken })).status).toBe(200);
    expect((await post('logout', { refreshToken: first.refreshToken })).status).toBe(200);
    expect((await refresh(second.refreshToken)).status).toBe(401);
    expect((await refresh(other.refreshToken)).status).toBe(200);
  });

  it('leaves no live token when racing a refresh', async () => {
    const { refreshToken } = await register();
    await Promise.allSettled([
      TokenService.refresh(refreshToken, client),
      TokenService.endSession(refreshToken),
    ]);
    expect(await prisma.refreshToken.count({ where: { revokedAt: null } })).toBe(0);
  });
});

describe('user lock', () => {
  it('makes a refresh wait for, and then respect, a deactivation in progress', async () => {
    const { refreshToken, user } = await register();
    let settled = false;
    let pending: Promise<unknown> = Promise.resolve();
    await withUserLock(user.id, async (tx) => {
      pending = TokenService.refresh(refreshToken, client).then(
        () => 'refreshed',
        (e: unknown) => (e as { statusCode?: number }).statusCode,
      );
      void pending.then(() => (settled = true));
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(settled).toBe(false);
      await tx.user.update({ where: { id: user.id }, data: { status: 'DEACTIVATED' } });
    });
    expect(await pending).toBe(403);
  });
});

describe('authenticate', () => {
  it('401s without a usable token', async () => {
    expect((await request(app).get('/auth/me')).status).toBe(401);
    expect((await me('garbage')).status).toBe(401);
    const { accessToken, refreshToken } = await register();
    expect((await me(refreshToken)).status).toBe(401);
    const basic = await request(app).get('/auth/me').set('Authorization', `Basic ${accessToken}`);
    expect(basic.status).toBe(401);
  });

  it('cuts off a deactivated or deleted user immediately, despite a valid access token', async () => {
    const { accessToken, user } = await register();
    await setStatus(user.id, 'DEACTIVATED');
    expect((await me(accessToken)).status).toBe(401);
    await prisma.user.delete({ where: { id: user.id } });
    expect((await me(accessToken)).status).toBe(401);
  });

  it('takes the role from the database, not from the token', async () => {
    const { user } = await register();
    const res = await me(jwt.sign(user.id, 'SUPER_ADMIN'));
    expect(res.body.data.role).toBe('CUSTOMER');
  });
});
