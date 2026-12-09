import { describe, expect, it } from 'vitest';
import secretKey from '../src/util/secretKey.js';

describe('secret keys', () => {
  it('generates four dash-separated groups of unambiguous characters', () => {
    expect(secretKey.generate()).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$/);
  });

  it('generates a different key each time', () => {
    const keys = new Set(Array.from({ length: 100 }, () => secretKey.generate()));
    expect(keys.size).toBe(100);
  });

  it('hashes the same key the same way however it is typed', () => {
    const key = 'K7QF-2M9X-PL4T-8W01';
    const typed = ['k7qf 2m9x pl4t 8w01', 'K7QF2M9XPL4T8WOI', 'k7qf-2m9x-pl4t-8wol'];
    for (const t of typed) expect(secretKey.hash(t)).toBe(secretKey.hash(key));
  });

  it('stores only a sha256 hex digest, never the key', () => {
    const key = secretKey.generate();
    expect(secretKey.hash(key)).toMatch(/^[0-9a-f]{64}$/);
    expect(secretKey.hash(key)).not.toContain(key);
  });

  it('gives different keys different hashes', () => {
    expect(secretKey.hash('AAAA-AAAA-AAAA-AAAA')).not.toBe(secretKey.hash('AAAA-AAAA-AAAA-AAAB'));
  });
});
