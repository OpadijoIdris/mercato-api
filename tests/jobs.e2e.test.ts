import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import app from '../src/app.js';
import { signInAs } from './helpers/auth.js';
import { resetTestDb } from './helpers/db.js';

let root: { bearer: string };

const post = (body: object, bearer = root.bearer) =>
  request(app).post('/admin/jobs').set('Authorization', bearer).send(body);
const list = (query = '', bearer = root.bearer) =>
  request(app).get(`/admin/jobs${query}`).set('Authorization', bearer);

beforeEach(async () => {
  await resetTestDb();
  root = await signInAs('SUPER_ADMIN');
});

describe('access', () => {
  it('401s anonymous callers and 403s customers and admins', async () => {
    expect((await request(app).get('/admin/jobs')).status).toBe(401);
    expect((await request(app).post('/admin/jobs').send({})).status).toBe(401);
    for (const role of ['CUSTOMER', 'ADMIN'] as const) {
      const { bearer } = await signInAs(role);
      expect((await list('', bearer)).status).toBe(403);
      expect((await post({ name: 'X' }, bearer)).status).toBe(403);
    }
  });
});

describe('POST /admin/jobs', () => {
  it('creates a job, trimming the name and dropping duplicate permissions', async () => {
    const res = await post({
      name: '  Customer Support ',
      description: 'Answers customers',
      permissions: ['customers:read', 'customers:read', 'customers:write'],
    });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      name: 'Customer Support',
      description: 'Answers customers',
      permissions: ['customers:read', 'customers:write'],
    });
  });

  it.each([
    [{ permissions: ['customers:read'] }, 'name: Required'],
    [{ name: 'S', permissions: ['customers:read'] }, 'name:'],
    [{ name: 'Sales' }, 'permissions: Required'],
    [{ name: 'Sales', permissions: [] }, 'permissions:'],
    [{ name: 'Sales', permissions: ['orders:delete'] }, 'permissions.0:'],
    [
      { name: 'Sales', permissions: ['customers:read'], description: 'x'.repeat(201) },
      'description:',
    ],
  ])('400s on invalid input %#', async (body, message) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(res.body.message).toContain(message);
  });

  it('409s on a duplicate name in a different case', async () => {
    await post({ name: 'Sales', permissions: ['customers:read'] });
    const res = await post({ name: 'sales', permissions: ['products:write'] });
    expect(res.status).toBe(409);
  });
});

describe('GET /admin/jobs', () => {
  it('returns a paginated, searchable list', async () => {
    await post({ name: 'Sales', permissions: ['customers:read'] });
    await post({ name: 'Marketer', permissions: ['products:write'] });

    const res = await list('?search=mark');
    expect(res.status).toBe(200);
    expect(res.body.data.items.map((j: { name: string }) => j.name)).toEqual(['Marketer']);
    expect(res.body.data.pagination).toEqual({ page: 1, limit: 20, total: 1, totalPages: 1 });
  });
});
