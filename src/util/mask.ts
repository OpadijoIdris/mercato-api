const REDACTED = '[REDACTED]';

// Keys whose values must never reach the logs. Compared lowercased without separators, so
// `refreshToken`, `refresh_token` and `Refresh-Token` all match.
const SECRET_KEYS = new Set([
  'authorization',
  'proxyauthorization',
  'cookie',
  'setcookie',
  'password',
  'pin',
  'apikey',
  'xapikey',
  'secret',
  'secretkey',
  'token',
  'accesstoken',
  'refreshtoken',
]);

const isSecret = (key: string): boolean =>
  SECRET_KEYS.has(key.toLowerCase().replaceAll(/[-_]/g, ''));

// Returns a copy with every secret replaced, at any depth. The input is never modified: it is
// the live request or response body.
export function maskSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(maskSecrets);
  if (!value || typeof value !== 'object' || value instanceof Date) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, v]) => [
      key,
      isSecret(key) && v !== null && v !== undefined ? REDACTED : maskSecrets(v),
    ]),
  );
}
