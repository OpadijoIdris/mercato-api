import { describe, expect, it } from 'vitest';
import { activateSchema } from '../src/auth/schemas/AuthSchema.js';
import openapi from '../src/docs/openapi.js';
import { createProductSchema } from '../src/product/schemas/ProductSchema.js';
import { createAdminSchema, listAdminsQuerySchema } from '../src/staff/schemas/AdminSchema.js';
import { updateJobSchema } from '../src/staff/schemas/JobSchema.js';
import { createUserSchema, updateCustomerSchema } from '../src/user/schemas/UserSchema.js';
import { validate } from '../src/util/validate.js';

describe('createProductSchema', () => {
  it('accepts a valid product, trims the name and strips unknown fields', () => {
    const value = validate(createProductSchema, { name: '  Mug ', price: 1500, extra: 'x' });
    expect(value).toEqual({ name: 'Mug', price: 1500 });
  });

  it('treats an empty description as absent', () => {
    expect(validate(createProductSchema, { name: 'Mug', price: 1, description: '' })).toEqual({
      name: 'Mug',
      price: 1,
    });
  });

  it.each([
    [{ price: 100 }, 'missing name'],
    [{ name: '   ', price: 100 }, 'blank name'],
    [{ name: 'Mug' }, 'missing price'],
    [{ name: 'Mug', price: -1 }, 'negative price'],
    [{ name: 'Mug', price: 9.99 }, 'fractional price'],
    [{ name: 'Mug', price: '100' }, 'string price'],
    [{ name: 'Mug', price: 100, stock: -2 }, 'negative stock'],
    [{ name: 'Mug', price: 2_147_483_648 }, 'price above the INTEGER column limit'],
  ])('rejects %o (%s) with a 400', (payload: unknown, _label: string) => {
    expect(() => validate(createProductSchema, payload)).toThrow(
      expect.objectContaining({ statusCode: 400 }),
    );
  });

  it('names the failing field in the error message', () => {
    expect(() => validate(createProductSchema, { price: 1 })).toThrow('name: Required');
    expect(() => validate(createProductSchema, { name: 'Mug', price: '100' })).toThrow(/^price: /);
  });
});

describe('user schemas', () => {
  const base = { email: ' Jane@Example.com ', password: 'longenough', firstName: 'Jane' };

  it('trims email and treats a blank phone as absent, null as clear', () => {
    const value = validate(createUserSchema, { ...base, lastName: 'Doe', phone: '   ' });
    expect(value).toEqual({ ...base, email: 'Jane@Example.com', lastName: 'Doe' });
    expect(validate(updateCustomerSchema, { phone: null })).toEqual({ phone: null });
  });

  it('rejects an invalid email or phone, naming the field', () => {
    expect(() => validate(createUserSchema, { ...base, lastName: 'D', email: 'nope' })).toThrow(
      /^email: /,
    );
    expect(() => validate(createUserSchema, { ...base, lastName: 'D', phone: '12ab' })).toThrow(
      'phone: must be 7-15 digits, optionally starting with +',
    );
  });

  it('never lets a request body choose a role', () => {
    for (const role of ['ADMIN', 'SUPER_ADMIN']) {
      const created = validate(createUserSchema, { ...base, lastName: 'D', role });
      expect(created).not.toHaveProperty('role');
      expect(validate(updateCustomerSchema, { lastName: 'D', role })).toEqual({ lastName: 'D' });
    }
  });

  it('requires at least one field on update, ignoring blanks', () => {
    expect(() => validate(updateCustomerSchema, {})).toThrow(
      'Provide at least one field to update',
    );
    expect(() => validate(updateCustomerSchema, { phone: '' })).toThrow(
      'Provide at least one field to update',
    );
  });
});

describe('generated API docs', () => {
  it('documents request bodies straight from the Zod schemas', () => {
    const { RegisterInput, CreateProductInput } = openapi.components.schemas;
    expect(RegisterInput).toMatchObject({
      required: ['email', 'password', 'firstName', 'lastName'],
      properties: { email: { format: 'email' }, password: { minLength: 8, maxLength: 72 } },
    });
    expect(CreateProductInput).toMatchObject({
      required: ['name', 'price'],
      properties: { price: { type: 'integer', minimum: 0, maximum: 2_147_483_647 } },
    });
    // Unknown keys are stripped, not rejected, so the docs must not claim otherwise.
    expect(RegisterInput).not.toHaveProperty('additionalProperties');
  });

  it('documents every staff RBAC endpoint, with the job rules from the schemas', () => {
    expect(Object.keys(openapi.paths)).toEqual(
      expect.arrayContaining([
        '/auth/admin/activate',
        '/admin/permissions',
        '/admin/jobs',
        '/admin/jobs/{id}',
        '/admin/admins',
        '/admin/admins/{id}',
        '/admin/admins/{id}/jobs',
        '/admin/admins/{id}/deactivate',
        '/admin/admins/{id}/reactivate',
        '/admin/admins/{id}/reset-key',
      ]),
    );
    const { CreateAdminInput, CreateJobInput } = openapi.components.schemas;
    expect(CreateAdminInput).toMatchObject({
      properties: { jobIds: { minItems: 1, maxItems: 5 } },
    });
    expect(CreateJobInput).toMatchObject({ required: ['name', 'permissions'] });
  });
});

describe('updateJobSchema', () => {
  it('accepts a partial update and drops duplicate permissions', () => {
    expect(
      validate(updateJobSchema, { permissions: ['customers:read', 'customers:read'] }),
    ).toEqual({ permissions: ['customers:read'] });
  });

  it.each([
    [{}, 'Provide at least one field to update'],
    [{ permissions: [] }, 'permissions:'],
    [{ name: 'X' }, 'name:'],
  ])('rejects %j', (body, message) => {
    expect(() => validate(updateJobSchema, body)).toThrow(message);
  });
});

describe('createAdminSchema', () => {
  const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
  const admin = (jobIds: string[]) => ({ firstName: 'A', lastName: 'B', email: 'a@b.co', jobIds });

  it('accepts 1 to 5 distinct jobs and never a password or role', () => {
    const value = validate(createAdminSchema, { ...admin([id(1)]), password: 'x', role: 'X' });
    expect(value).toEqual(admin([id(1)]));
    expect(() => validate(createAdminSchema, admin([1, 2, 3, 4, 5].map(id)))).not.toThrow();
  });

  it.each([
    [[], 'no jobs'],
    [[1, 2, 3, 4, 5, 6].map(id), 'six jobs'],
    [[id(1), id(1)], 'a duplicate'],
    [['not-a-uuid'], 'a malformed id'],
  ])('rejects %#: %s', (jobIds) => {
    expect(() => validate(createAdminSchema, admin(jobIds as string[]))).toThrow('jobIds');
  });
});

describe('activateSchema', () => {
  const body = { email: 'a@b.co', secretKey: ' K7QF-2M9X-PL4T-8WZD ', password: 'long-enough' };

  it('trims the key and keeps the password as sent', () => {
    expect(validate(activateSchema, body)).toEqual({ ...body, secretKey: 'K7QF-2M9X-PL4T-8WZD' });
  });

  it.each([
    [{ secretKey: '' }, 'secretKey:'],
    [{ password: 'short' }, 'password:'],
    [{ email: 'nope' }, 'email:'],
  ])('rejects %j', (overrides, message) => {
    expect(() => validate(activateSchema, { ...body, ...overrides })).toThrow(message);
  });
});

describe('listAdminsQuerySchema', () => {
  it('coerces paging, accepts a known status and rejects an unknown one', () => {
    expect(validate(listAdminsQuerySchema, { page: '2', status: 'ACTIVE' })).toEqual({
      page: 2,
      limit: 20,
      status: 'ACTIVE',
    });
    expect(() => validate(listAdminsQuerySchema, { status: 'BANNED' })).toThrow('status:');
  });
});
