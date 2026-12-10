import { createHash, randomInt } from 'node:crypto';

// One-time admin activation keys, e.g. K7QF-2M9X-PL4T-8WZD. People type these, so they use
// Crockford base32: no I, L, O or U, which are easily misread. 16 characters x 5 bits = 80 random
// bits, unguessable within a 72-hour, rate-limited window, so a fast sha256 is enough to store
// it (unlike passwords, which need slow bcrypt).
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const LENGTH = 16;
const GROUP = 4;

// randomInt draws each character uniformly (no modulo bias).
function generate(): string {
  const chars = Array.from({ length: LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]);
  return chars
    .join('')
    .match(new RegExp(`.{${GROUP}}`, 'g'))!
    .join('-');
}

// Forgiving of how a person types it: any case, with or without dashes or spaces, and the
// look-alikes O -> 0, I/L -> 1 (Crockford's decoding rules).
function normalize(input: string): string {
  return input.toUpperCase().replaceAll(/[\s-]/g, '').replaceAll('O', '0').replaceAll(/[IL]/g, '1');
}

const hash = (key: string): string => createHash('sha256').update(normalize(key)).digest('hex');

export default { generate, normalize, hash };
