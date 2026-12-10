import { z } from 'zod';
import config from '../config/env.js';
import { PERMISSIONS } from '../auth/constants/Permissions.js';
import {
  activateSchema,
  loginSchema,
  refreshSchema,
  registerSchema,
} from '../auth/schemas/AuthSchema.js';
import { createProductSchema } from '../product/schemas/ProductSchema.js';
import { createAdminSchema, replaceAdminJobsSchema } from '../staff/schemas/AdminSchema.js';
import { createJobSchema, updateJobSchema } from '../staff/schemas/JobSchema.js';
import { updateCustomerSchema } from '../user/schemas/UserSchema.js';

// Request bodies are generated from the same Zod schemas the controllers validate with, so the
// docs can't drift from the real rules. `io: 'input'` describes what clients send.
const requestSchema = (schema: z.ZodType) => {
  const { $schema: _dialect, ...jsonSchema } = z.toJSONSchema(schema, { io: 'input' });
  return jsonSchema;
};

const envelope = (data: Record<string, unknown>) => ({
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['success', 'failed'] },
    message: { type: 'string' },
    data,
  },
});

// Shared by every list endpoint (see src/util/pagination.ts).
const pageParams = [
  { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
  {
    name: 'limit',
    in: 'query',
    schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
  },
];

const paginated = (itemRef: string) => ({
  type: 'object',
  properties: {
    items: { type: 'array', items: { $ref: itemRef } },
    pagination: { $ref: '#/components/schemas/Pagination' },
  },
});

const jsonBody = (name: string) => ({
  required: true,
  content: { 'application/json': { schema: { $ref: `#/components/schemas/${name}` } } },
});

const jsonResponse = (description: string, name: string) => ({
  description,
  content: {
    'application/json': { schema: envelope({ $ref: `#/components/schemas/${name}` }) },
  },
});

const rateLimited = { '429': { description: 'Too many attempts: see the Retry-After header' } };

// Staff routes: the super admin passes every permission check.
const needs = (permission: string) => ({
  '401': { description: 'Authentication required' },
  '403': { description: `Needs the \`${permission}\` permission` },
});

const superAdminErrors = {
  '401': { description: 'Authentication required' },
  '403': { description: 'Super admin only' },
};

const idParam = [
  { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
];

const searchParam = (description: string) => ({
  name: 'search',
  in: 'query',
  description,
  schema: { type: 'string' },
});

const paginatedResponse = (description: string, name: string) => ({
  description,
  content: {
    'application/json': { schema: envelope(paginated(`#/components/schemas/${name}`)) },
  },
});

const deleted = (description: string) => ({
  description,
  content: { 'application/json': { schema: envelope({ type: 'null' }) } },
});

const tokenPairProperties = {
  accessToken: { type: 'string', description: 'JWT. Send as `Authorization: Bearer <token>`' },
  refreshToken: { type: 'string', description: 'Single use: exchange it at /auth/refresh' },
  expiresIn: { type: 'integer', description: 'Access token lifetime in seconds' },
};

const openapi = {
  openapi: '3.1.0',
  info: {
    title: 'Mercato API',
    version: '1.0.0',
    description:
      'Mercato e-commerce API. Every response uses the { status, message, data } envelope, ' +
      'and every list endpoint is paginated as { items, pagination }.',
  },
  servers: [{ url: config.apiUrl, description: 'API server' }],
  paths: {
    '/health': {
      get: {
        tags: ['System'],
        summary: 'Health check',
        responses: { '200': { description: 'Service is up' } },
      },
    },
    '/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Register a customer and log in',
        requestBody: jsonBody('RegisterInput'),
        responses: {
          '201': jsonResponse('Registered', 'AuthResult'),
          '400': { description: 'Validation failed' },
          '409': { description: 'Email already in use' },
          ...rateLimited,
        },
      },
    },
    '/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Log in',
        requestBody: jsonBody('LoginInput'),
        responses: {
          '200': jsonResponse('Logged in', 'AuthResult'),
          '400': { description: 'Validation failed' },
          '401': { description: 'Invalid email or password' },
          '403': { description: 'Account not active' },
          ...rateLimited,
        },
      },
    },
    '/auth/admin/activate': {
      post: {
        tags: ['Auth'],
        summary: 'Activate an admin account with its one-time key and choose a password',
        description:
          'For admins created by the super admin (or whose key was reset). The key is single ' +
          'use and expires (72 hours by default). It is accepted in any letter case, with or ' +
          'without dashes. Every failure returns the same 401, so the endpoint does not reveal ' +
          'which emails belong to admins.',
        requestBody: jsonBody('ActivateInput'),
        responses: {
          '200': jsonResponse('Account activated and logged in', 'AuthResult'),
          '400': { description: 'Validation failed' },
          '401': { description: 'Invalid or expired activation key' },
          ...rateLimited,
        },
      },
    },
    '/auth/refresh': {
      post: {
        tags: ['Auth'],
        summary: 'Exchange a refresh token for a new pair',
        description:
          'Each refresh token works once. Replaying one more than 10 seconds after it was used ' +
          'ends the whole session.',
        requestBody: jsonBody('RefreshInput'),
        responses: {
          '200': jsonResponse('Tokens refreshed', 'TokenPair'),
          '400': { description: 'Validation failed' },
          '401': { description: 'Invalid or expired refresh token' },
          '403': { description: 'Account not active' },
        },
      },
    },
    '/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'End the session a refresh token belongs to',
        requestBody: jsonBody('RefreshInput'),
        responses: {
          '200': { description: 'Logged out' },
          '400': { description: 'Validation failed' },
        },
      },
    },
    '/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Current user',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': jsonResponse('Current user', 'Me'),
          '401': { description: 'Authentication required' },
        },
      },
    },
    '/products': {
      get: {
        tags: ['Products'],
        summary: 'List products (paginated, newest first)',
        parameters: [
          ...pageParams,
          {
            name: 'search',
            in: 'query',
            description: 'Case-insensitive match on product name',
            schema: { type: 'string' },
          },
        ],
        responses: {
          '200': {
            description: 'Products',
            content: {
              'application/json': {
                schema: envelope(paginated('#/components/schemas/Product')),
              },
            },
          },
          '400': { description: 'Invalid query parameters' },
        },
      },
      post: {
        tags: ['Products'],
        summary: 'Create a product',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreateProductInput' } },
          },
        },
        responses: {
          '201': {
            description: 'Product created',
            content: {
              'application/json': { schema: envelope({ $ref: '#/components/schemas/Product' }) },
            },
          },
          '400': { description: 'Validation failed or malformed JSON body' },
          ...needs('products:write'),
        },
      },
    },
    '/products/{id}': {
      get: {
        tags: ['Products'],
        summary: 'Get a product by id',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          '200': {
            description: 'Product',
            content: {
              'application/json': { schema: envelope({ $ref: '#/components/schemas/Product' }) },
            },
          },
          '404': { description: 'Product not found' },
        },
      },
    },
    '/admin/customers': {
      get: {
        tags: ['Admin: customers'],
        summary: 'List customers (paginated, newest first)',
        security: [{ bearerAuth: [] }],
        parameters: [
          ...pageParams,
          {
            name: 'search',
            in: 'query',
            description: 'Case-insensitive match on email, first name or last name',
            schema: { type: 'string' },
          },
        ],
        responses: {
          '200': {
            description: 'Customers',
            content: {
              'application/json': { schema: envelope(paginated('#/components/schemas/User')) },
            },
          },
          '400': { description: 'Invalid query parameters' },
          ...needs('customers:read'),
        },
      },
    },
    '/admin/customers/{id}': {
      parameters: [
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      get: {
        tags: ['Admin: customers'],
        summary: 'Get a customer',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': jsonResponse('Customer', 'User'),
          ...needs('customers:read'),
          '404': { description: 'Customer not found' },
        },
      },
      patch: {
        tags: ['Admin: customers'],
        summary: 'Update a customer',
        security: [{ bearerAuth: [] }],
        requestBody: jsonBody('UpdateCustomerInput'),
        responses: {
          '200': jsonResponse('Customer updated', 'User'),
          '400': { description: 'Validation failed' },
          ...needs('customers:write'),
          '404': { description: 'Customer not found' },
          '409': { description: 'Email already in use' },
        },
      },
    },
    '/admin/permissions': {
      get: {
        tags: ['Admin: jobs'],
        summary: 'The permission catalogue jobs are built from',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': {
            description: 'Permissions',
            content: {
              'application/json': {
                schema: envelope({
                  type: 'object',
                  properties: {
                    permissions: {
                      type: 'array',
                      items: { $ref: '#/components/schemas/Permission' },
                    },
                  },
                }),
              },
            },
          },
          ...superAdminErrors,
        },
      },
    },
    '/admin/jobs': {
      get: {
        tags: ['Admin: jobs'],
        summary: 'List jobs (paginated, alphabetical)',
        security: [{ bearerAuth: [] }],
        parameters: [...pageParams, searchParam('Case-insensitive match on job name')],
        responses: {
          '200': paginatedResponse('Jobs', 'Job'),
          '400': { description: 'Invalid query parameters' },
          ...superAdminErrors,
        },
      },
      post: {
        tags: ['Admin: jobs'],
        summary: 'Create a job: a named bundle of permissions',
        security: [{ bearerAuth: [] }],
        requestBody: jsonBody('CreateJobInput'),
        responses: {
          '201': jsonResponse('Job created', 'Job'),
          '400': { description: 'Validation failed' },
          ...superAdminErrors,
          '409': { description: 'A job with this name already exists (in any letter case)' },
        },
      },
    },
    '/admin/jobs/{id}': {
      parameters: idParam,
      get: {
        tags: ['Admin: jobs'],
        summary: 'Get a job',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': jsonResponse('Job', 'Job'),
          ...superAdminErrors,
          '404': { description: 'Job not found' },
        },
      },
      patch: {
        tags: ['Admin: jobs'],
        summary: 'Update a job',
        description: 'Admins holding the job get the new permissions on their next request.',
        security: [{ bearerAuth: [] }],
        requestBody: jsonBody('UpdateJobInput'),
        responses: {
          '200': jsonResponse('Job updated', 'Job'),
          '400': { description: 'Validation failed' },
          ...superAdminErrors,
          '404': { description: 'Job not found' },
          '409': { description: 'A job with this name already exists (in any letter case)' },
        },
      },
      delete: {
        tags: ['Admin: jobs'],
        summary: 'Delete a job',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': deleted('Job deleted'),
          ...superAdminErrors,
          '404': { description: 'Job not found' },
          '409': { description: 'The job is assigned to admins. Reassign them first' },
        },
      },
    },
    '/admin/admins': {
      get: {
        tags: ['Admin: admins'],
        summary: 'List admins (paginated, newest first)',
        security: [{ bearerAuth: [] }],
        parameters: [
          ...pageParams,
          searchParam('Case-insensitive match on email, first name or last name'),
          { name: 'status', in: 'query', schema: { $ref: '#/components/schemas/UserStatus' } },
        ],
        responses: {
          '200': paginatedResponse('Admins', 'Admin'),
          '400': { description: 'Invalid query parameters' },
          ...superAdminErrors,
        },
      },
      post: {
        tags: ['Admin: admins'],
        summary: 'Create an admin and get their one-time secret key',
        description:
          'The admin is created PENDING_ACTIVATION with no password. Hand them the secret key: ' +
          'it is returned only in this response. They activate at /auth/admin/activate.',
        security: [{ bearerAuth: [] }],
        requestBody: jsonBody('CreateAdminInput'),
        responses: {
          '201': jsonResponse('Admin created', 'IssuedAdmin'),
          '400': { description: 'Validation failed, or an unknown job' },
          ...superAdminErrors,
          '409': { description: 'Email already in use' },
        },
      },
    },
    '/admin/admins/{id}': {
      parameters: idParam,
      get: {
        tags: ['Admin: admins'],
        summary: 'Get an admin',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': jsonResponse('Admin', 'Admin'),
          ...superAdminErrors,
          '404': { description: 'Admin not found' },
        },
      },
      delete: {
        tags: ['Admin: admins'],
        summary: 'Delete an admin and their sessions',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': deleted('Admin deleted'),
          ...superAdminErrors,
          '404': { description: 'Admin not found' },
        },
      },
    },
    '/admin/admins/{id}/jobs': {
      parameters: idParam,
      patch: {
        tags: ['Admin: admins'],
        summary: "Replace an admin's jobs (1-5)",
        security: [{ bearerAuth: [] }],
        requestBody: jsonBody('ReplaceAdminJobsInput'),
        responses: {
          '200': jsonResponse('Admin jobs updated', 'Admin'),
          '400': { description: 'Validation failed, or an unknown job' },
          ...superAdminErrors,
          '404': { description: 'Admin not found' },
        },
      },
    },
    '/admin/admins/{id}/deactivate': {
      parameters: idParam,
      post: {
        tags: ['Admin: admins'],
        summary: 'Deactivate an admin',
        description: 'Takes effect at once: their sessions and any unused key are revoked.',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': jsonResponse('Admin deactivated', 'Admin'),
          ...superAdminErrors,
          '404': { description: 'Admin not found' },
          '409': { description: 'Admin is already deactivated' },
        },
      },
    },
    '/admin/admins/{id}/reactivate': {
      parameters: idParam,
      post: {
        tags: ['Admin: admins'],
        summary: 'Reactivate an admin',
        description:
          'Back to ACTIVE, or to PENDING_ACTIVATION if they never set a password (then issue ' +
          'them a key with reset-key).',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': jsonResponse('Admin reactivated', 'Admin'),
          ...superAdminErrors,
          '404': { description: 'Admin not found' },
          '409': { description: 'Admin is not deactivated' },
        },
      },
    },
    '/admin/admins/{id}/reset-key': {
      parameters: idParam,
      post: {
        tags: ['Admin: admins'],
        summary: "Reset an admin's access with a new one-time key",
        description:
          'Clears their password, ends their sessions, voids older keys and returns a new key. ' +
          'The admin re-activates with it. Also replaces a lost or expired key.',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': jsonResponse('New secret key issued', 'IssuedAdmin'),
          ...superAdminErrors,
          '404': { description: 'Admin not found' },
          '409': { description: 'Admin is deactivated. Reactivate them first' },
        },
      },
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    schemas: {
      RegisterInput: requestSchema(registerSchema),
      LoginInput: requestSchema(loginSchema),
      RefreshInput: requestSchema(refreshSchema),
      ActivateInput: requestSchema(activateSchema),
      TokenPair: { type: 'object', properties: tokenPairProperties },
      AuthResult: {
        type: 'object',
        properties: { user: { $ref: '#/components/schemas/User' }, ...tokenPairProperties },
      },
      Role: { type: 'string', enum: ['CUSTOMER', 'ADMIN', 'SUPER_ADMIN'] },
      UserStatus: { type: 'string', enum: ['PENDING_ACTIVATION', 'ACTIVE', 'DEACTIVATED'] },
      User: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          email: { type: 'string', format: 'email' },
          firstName: { type: 'string' },
          lastName: { type: 'string' },
          phone: { type: ['string', 'null'] },
          role: { $ref: '#/components/schemas/Role' },
          status: { $ref: '#/components/schemas/UserStatus' },
          lastLoginAt: { type: ['string', 'null'], format: 'date-time' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      Me: {
        description: 'The user. Staff also get `jobs` and `permissions`; customers do not.',
        allOf: [
          { $ref: '#/components/schemas/User' },
          {
            type: 'object',
            properties: {
              jobs: { type: 'array', items: { $ref: '#/components/schemas/AdminJob' } },
              permissions: { type: 'array', items: { $ref: '#/components/schemas/Permission' } },
            },
          },
        ],
      },
      Permission: { type: 'string', enum: [...PERMISSIONS] },
      Job: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string' },
          description: { type: ['string', 'null'] },
          permissions: { type: 'array', items: { $ref: '#/components/schemas/Permission' } },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      CreateJobInput: requestSchema(createJobSchema),
      UpdateJobInput: requestSchema(updateJobSchema),
      AdminJob: {
        type: 'object',
        properties: { id: { type: 'string', format: 'uuid' }, name: { type: 'string' } },
      },
      Admin: {
        allOf: [
          { $ref: '#/components/schemas/User' },
          {
            type: 'object',
            properties: {
              jobs: { type: 'array', items: { $ref: '#/components/schemas/AdminJob' } },
            },
          },
        ],
      },
      IssuedAdmin: {
        type: 'object',
        properties: {
          admin: { $ref: '#/components/schemas/Admin' },
          secretKey: {
            type: 'string',
            description: 'One-time activation key. Shown only in this response',
            example: 'K7QF-2M9X-PL4T-8WZD',
          },
          secretKeyExpiresAt: { type: 'string', format: 'date-time' },
        },
      },
      CreateAdminInput: requestSchema(createAdminSchema),
      ReplaceAdminJobsInput: requestSchema(replaceAdminJobsSchema),
      Pagination: {
        type: 'object',
        properties: {
          page: { type: 'integer' },
          limit: { type: 'integer' },
          total: { type: 'integer', description: 'Items matching the filters, across all pages' },
          totalPages: { type: 'integer' },
        },
      },
      UpdateCustomerInput: requestSchema(updateCustomerSchema),
      Product: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string' },
          description: { type: ['string', 'null'] },
          price: { type: 'integer', description: 'Smallest currency unit (kobo, cents)' },
          stock: { type: 'integer' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      CreateProductInput: requestSchema(createProductSchema),
    },
  },
};

export default openapi;
