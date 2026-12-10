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

// A whole number of at least `min`. Fails at startup rather than silently using a bad value.
const wholeNumber = (key: string, fallback: number, min = 1): number => {
  const raw = process.env[key];
  const n = raw ? Number(raw) : fallback;
  if (!Number.isInteger(n) || n < min) {
    throw new Error(`${key} must be a whole number of at least ${min}`);
  }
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
  jwtAccessTtl: wholeNumber('JWT_ACCESS_TTL', 900),
  refreshTokenTtlDays: wholeNumber('REFRESH_TOKEN_TTL_DAYS', 30),
  // How long an admin's one-time activation key works.
  activationKeyTtlHours: wholeNumber('ACTIVATION_KEY_TTL_HOURS', 72),
  // How many proxies in front of the app may set X-Forwarded-For. With 0 the header is ignored:
  // anyone can send it, so trusting it without a proxy lets clients fake their IP.
  trustProxy: wholeNumber('TRUST_PROXY', 0, 0),
  // Per IP: failed logins per 15 minutes, and registrations per hour.
  loginRateLimit: wholeNumber('LOGIN_RATE_LIMIT', 10),
  registerRateLimit: wholeNumber('REGISTER_RATE_LIMIT', 5),
};

export default config;
