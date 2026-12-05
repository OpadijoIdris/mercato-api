import type { Express } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetTestDb } from './helpers/db.js';

const customer = {
  email: 'jane@example.com',
  password: 'longenough',
  firstName: 'Jane',
  lastName: 'Doe',
};

// A fresh app with the real default limits (other test files raise them) and empty counters.
async function freshApp(trustProxy = ''): Promise<Express> {
  vi.resetModules();
  vi.stubEnv('LOGIN_RATE_LIMIT', '');
  vi.stubEnv('REGISTER_RATE_LIMIT', '');
  vi.stubEnv('TRUST_PROXY', trustProxy);
  return (await import('../src/app.js')).default;
}

const register = (app: Express, body: object = customer, ip = '203.0.113.1') =>
  request(app).post('/auth/register').set('X-Forwarded-For', ip).send(body);
const login = (app: Express, password: string, ip = '203.0.113.1') =>
  request(app)
    .post('/auth/login')
    .set('X-Forwarded-For', ip)
    .send({ email: customer.email, password });

async function failLogins(app: Express, times: number, ip?: string) {
  for (let i = 0; i < times; i++) expect((await login(app, 'wrong-password', ip)).status).toBe(401);
}

// Each attempt runs a deliberately slow password hash, and these tests make many.
vi.setConfig({ testTimeout: 120_000 });

beforeEach(async () => {
  await resetTestDb();
});

describe('login limit', () => {
  it('blocks after 10 failures, even a correct password, with the standard envelope', async () => {
    const app = await freshApp();
    await register(app);
    await failLogins(app, 10);
    const res = await login(app, customer.password);
    expect(res.status).toBe(429);
    expect(res.body).toEqual({
      status: 'failed',
      message: 'Too many attempts. Try again later',
      data: null,
    });
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('does not count successful logins, nor let them clear earlier failures', async () => {
    const app = await freshApp();
    await register(app);
    await failLogins(app, 9);
    for (let i = 0; i < 3; i++) expect((await login(app, customer.password)).status).toBe(200);
    await failLogins(app, 1);
    expect((await login(app, 'wrong-password')).status).toBe(429);
  });

  it('cannot be beaten by sending guesses all at once', async () => {
    const app = await freshApp();
    const results = await Promise.all(Array.from({ length: 14 }, () => login(app, 'wrong')));
    expect(results.filter((r) => r.status === 401)).toHaveLength(10);
    expect(results.filter((r) => r.status === 429)).toHaveLength(4);
  });
});

describe('register limit', () => {
  it('blocks the 6th attempt, counting failures', async () => {
    const app = await freshApp();
    for (let i = 0; i < 5; i++) expect((await register(app, {})).status).toBe(400);
    expect((await register(app)).status).toBe(429);
  });
});

describe('client IP', () => {
  it('ignores a forged X-Forwarded-For by default', async () => {
    const app = await freshApp();
    for (let i = 0; i < 5; i++) await register(app, {}, `203.0.113.${i}`);
    expect((await register(app, {}, '203.0.113.99')).status).toBe(429);
  });

  it('behind one trusted proxy, separates clients but ignores addresses they prepend', async () => {
    const app = await freshApp('1');
    // The proxy appends the real address last; everything before it is client-supplied.
    for (let i = 0; i < 5; i++) await register(app, {}, `10.0.0.${i}, 203.0.113.1`);
    expect((await register(app, {}, '10.0.0.99, 203.0.113.1')).status).toBe(429);
    expect((await register(app, {}, '203.0.113.2')).status).toBe(400);
  });
});
