import dotenv from 'dotenv';

dotenv.config({ quiet: true });

const num = (v: string | undefined, fallback: number): number => {
  const n = Number(v);
  return Number.isFinite(n) && v !== undefined && v !== '' ? n : fallback;
};

const required = (key: string, value: string | undefined): string => {
  if (process.env.NODE_ENV === 'test') return value ?? `test-${key}`;
  if (!value) throw new Error(`Missing required env var: ${key}`);
  return value;
};

// A whole number of at least 1. Fails at startup rather than silently using a bad lifetime.
const positiveInt = (key: string, fallback: number): number => {
  const raw = process.env[key];
  const n = raw ? Number(raw) : fallback;
  if (!Number.isInteger(n) || n < 1) throw new Error(`${key} must be a positive whole number`);
  return n;
};

// HS256 is only as strong as its key: a short secret can be brute-forced offline.
const secret = (key: string): string => {
  const value = required(key, process.env[key]);
  if (process.env.NODE_ENV !== 'test' && value.length < 32) {
    throw new Error(`${key} must be at least 32 characters`);
  }
  return value;
};

const config = {
  env: process.env.NODE_ENV ?? 'development',
  port: num(process.env.PORT, 3000),
  databaseUrl: required('DATABASE_URL', process.env.DATABASE_URL),
  logLevel: process.env.LOG_LEVEL ?? 'info',
  apiUrl: process.env.API_URL ?? 'http://localhost:3000',
  jwtAccessSecret: secret('JWT_ACCESS_SECRET'),
  // Seconds.
  jwtAccessTtl: positiveInt('JWT_ACCESS_TTL', 900),
  refreshTokenTtlDays: positiveInt('REFRESH_TOKEN_TTL_DAYS', 30),
};

export default config;
