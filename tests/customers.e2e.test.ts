import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import app from '../src/app.js';
import { signInAs } from './helpers/auth.js';
import { resetTestDb } from './helpers/db.js';

const MISSING_ID = '00000000-0000-0000-0000-000000000000';
let customer: { id: string; bearer: string };
let admin: { id: string; bearer: string };

const get = (path: string, bearer = admin.bearer) =>
  request(app).get(`/admin/customers${path}`).set('Authorization', bearer);
const patch = (id: string, body: object, bearer = admin.bearer) =>
  request(app).patch(`/admin/customers/${id}`).set('Authorization', bearer).send(body);

beforeEach(async () => {
  await resetTestDb();
  customer = await signInAs('CUSTOMER');
  admin = await signInAs('ADMIN', ['customers:read', 'customers:write']);
});

describe('access', () => {
  it('401s anonymous callers and 403s customers on every staff route', async () => {
    const id = customer.id;
    const send = (bearer?: string) =>
      [
        request(app).get('/admin/customers'),
        request(app).get(`/admin/customers/${id}`),
        request(app).patch(`/admin/customers/${id}`).send({ lastName: 'X' }),
        request(app).post('/products').send({ name: 'Mug', price: 1 }),
      ].map((r) => (bearer ? r.set('Authorization', bearer) : r));
    for (const res of await Promise.all(send())) expect(res.status).toBe(401);
    for (const res of await Promise.all(send(customer.bearer))) expect(res.status).toBe(403);
  });

  it('needs customers:read to view and customers:write to edit', async () => {
    const reader = await signInAs('ADMIN', ['customers:read']);
    expect((await get('', reader.bearer)).status).toBe(200);
    expect((await get(`/${customer.id}`, reader.bearer)).status).toBe(200);
    expect((await patch(customer.id, { lastName: 'X' }, reader.bearer)).status).toBe(403);

    const noJobs = await signInAs('ADMIN');
    expect((await get('', noJobs.bearer)).status).toBe(403);
  });

  it('lets the super admin in as staff', async () => {
    const root = await signInAs('SUPER_ADMIN');
    expect((await get('', root.bearer)).status).toBe(200);
  });

  it('no longer serves /users', async () => {
    const res = await request(app).get('/users').set('Authorization', admin.bearer);
    expect(res.status).toBe(404);
  });
});

describe('customer management', () => {
  it('lists customers only, without passwords or caching', async () => {
    const res = await get('?page=1&limit=10');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.data.pagination).toEqual({ page: 1, limit: 10, total: 1, totalPages: 1 });
    expect(res.body.data.items.map((u: { id: string }) => u.id)).toEqual([customer.id]);
    expect(res.body.data.items[0]).not.toHaveProperty('password');
    expect((await get('?limit=500')).status).toBe(400);
  });

  it('gets and updates a customer, but never their role', async () => {
    expect((await get(`/${customer.id}`)).body.data.id).toBe(customer.id);
    const res = await patch(customer.id, { lastName: 'Smith', role: 'ADMIN' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ lastName: 'Smith', role: 'CUSTOMER' });
    expect((await patch(customer.id, { role: 'ADMIN' })).status).toBe(400);
    expect((await patch(customer.id, {})).status).toBe(400);
    expect((await patch(MISSING_ID, { lastName: 'X' })).status).toBe(404);
  });

  it('cannot see or edit staff accounts', async () => {
    const root = await signInAs('SUPER_ADMIN');
    for (const id of [admin.id, root.id]) {
      expect((await get(`/${id}`)).status).toBe(404);
      expect((await patch(id, { email: 'taken-over@test.com' })).status).toBe(404);
    }
  });
});
