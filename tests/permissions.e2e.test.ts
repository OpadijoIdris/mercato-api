import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import app from '../src/app.js';
import { PERMISSIONS } from '../src/auth/constants/Permissions.js';
import { signInAs } from './helpers/auth.js';
import { resetTestDb } from './helpers/db.js';

const get = (bearer?: string) => {
  const req = request(app).get('/admin/permissions');
  return bearer ? req.set('Authorization', bearer) : req;
};

beforeEach(async () => {
  await resetTestDb();
});

describe('GET /admin/permissions', () => {
  it('returns the catalogue to the super admin, uncached', async () => {
    const root = await signInAs('SUPER_ADMIN');
    const res = await get(root.bearer);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ permissions: [...PERMISSIONS] });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('401s anonymous callers and 403s customers and admins', async () => {
    expect((await get()).status).toBe(401);
    expect((await get((await signInAs('CUSTOMER')).bearer)).status).toBe(403);
    expect((await get((await signInAs('ADMIN')).bearer)).status).toBe(403);
  });
});
