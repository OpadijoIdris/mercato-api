import { createHash, randomBytes } from 'node:crypto';

// 256 random bits: unguessable, so a fast hash is enough to store it safely. (Passwords need
// slow bcrypt because people choose guessable ones.)
const generate = (): string => randomBytes(32).toString('base64url');

const hash = (token: string): string => createHash('sha256').update(token).digest('hex');

export default { generate, hash };
