import jwt from 'jsonwebtoken';
import { z } from 'zod';
import config from '../config/env.js';
import { Role } from '../user/constants/Roles.js';

const claimsSchema = z.object({ sub: z.uuid(), role: z.enum(Role), exp: z.number() });
export type AccessTokenClaims = z.infer<typeof claimsSchema>;

const sign = (userId: string, role: Role): string =>
  jwt.sign({ role }, config.jwtAccessSecret, {
    algorithm: 'HS256',
    subject: userId,
    expiresIn: config.jwtAccessTtl,
  });

// Returns null for any token that is not ours, was altered, is malformed or has expired.
function verify(token: string): AccessTokenClaims | null {
  try {
    // Pin the algorithm: never let the token's own header choose how it is verified.
    const payload = jwt.verify(token, config.jwtAccessSecret, { algorithms: ['HS256'] });
    return claimsSchema.safeParse(payload).data ?? null;
  } catch (e) {
    if (e instanceof jwt.JsonWebTokenError) return null;
    throw e;
  }
}

export default { sign, verify };
