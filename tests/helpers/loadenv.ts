import { testDbUrl } from './testDbUrl.js';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = testDbUrl;
// Every test request comes from one IP. rateLimit.e2e.test.ts restores the real limits.
process.env.LOGIN_RATE_LIMIT = '1000';
process.env.REGISTER_RATE_LIMIT = '1000';
process.env.TRUST_PROXY = '0';
