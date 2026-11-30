import jsonwebtoken from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import config from '../src/config/env.js';
import jwt from '../src/util/jwt.js';
import opaqueToken from '../src/util/opaqueToken.js';

const USER_ID = '7f9c24e8-3b12-4fef-91e0-56a2d5a0c111';

const signed = (payload: object, options: jsonwebtoken.SignOptions): string =>
  jsonwebtoken.sign(payload, config.jwtAccessSecret, { subject: USER_ID, ...options });

describe('access tokens', () => {
  it('round-trips the claims and expires after the configured lifetime', () => {
    const before = Math.floor(Date.now() / 1000);
    const claims = jwt.verify(jwt.sign(USER_ID, 'ADMIN'));
    expect(claims).toMatchObject({ sub: USER_ID, role: 'ADMIN' });
    expect(claims?.exp).toBeGreaterThanOrEqual(before + config.jwtAccessTtl);
    expect(claims?.exp).toBeLessThanOrEqual(before + config.jwtAccessTtl + 5);
  });

  it('rejects garbage, foreign-secret and unsigned tokens', () => {
    const options = { subject: USER_ID, expiresIn: 60 };
    expect(jwt.verify('not-a-token')).toBeNull();
    expect(jwt.verify(jsonwebtoken.sign({ role: 'ADMIN' }, 'other', options))).toBeNull();
    const unsigned = jsonwebtoken.sign({ role: 'ADMIN' }, '', { ...options, algorithm: 'none' });
    expect(jwt.verify(unsigned)).toBeNull();
  });

  it('rejects expired, wrong-algorithm, unknown-role and never-expiring tokens', () => {
    expect(jwt.verify(signed({ role: 'ADMIN' }, { expiresIn: -1 }))).toBeNull();
    expect(jwt.verify(signed({ role: 'ADMIN' }, { expiresIn: 60, algorithm: 'HS512' }))).toBeNull();
    expect(jwt.verify(signed({ role: 'ROOT' }, { expiresIn: 60 }))).toBeNull();
    expect(jwt.verify(signed({ role: 'ADMIN' }, {}))).toBeNull();
    // Control: the same helper with valid options is accepted.
    expect(jwt.verify(signed({ role: 'ADMIN' }, { expiresIn: 60 }))).not.toBeNull();
  });
});

describe('opaque tokens', () => {
  it('are unique and hash deterministically', () => {
    const token = opaqueToken.generate();
    expect(token).toHaveLength(43);
    expect(opaqueToken.generate()).not.toBe(token);
    expect(opaqueToken.hash(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(opaqueToken.hash(token)).toBe(opaqueToken.hash(token));
  });
});
