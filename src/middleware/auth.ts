import type { NextFunction, Request, Response } from 'express';
import { UserStatus } from '../user/constants/UserStatus.js';
import type { User } from '../user/models/User.js';
import UserRepository from '../user/repository/UserRepository.js';
import AppError from '../util/AppError.js';
import jwt from '../util/jwt.js';

declare module 'express-serve-static-core' {
  interface Request {
    // Set by `authenticate`.
    user?: User;
  }
}

const unauthenticated = (): AppError => new AppError(401, 'Authentication required');

// Loads the user from the database on every request instead of trusting the token's claims, so a
// deactivation, deletion or role change takes effect immediately.
export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const token = /^Bearer ([^\s]+)$/i.exec(req.get('authorization') ?? '')?.[1];
  const claims = token ? jwt.verify(token) : null;
  if (!claims) throw unauthenticated();

  const user = await UserRepository.findById(claims.sub);
  if (user?.status !== UserStatus.ACTIVE) throw unauthenticated();
  req.user = user;
  next();
}

// The signed-in user, on routes behind `authenticate`.
export function currentUser(req: Request): User {
  if (!req.user) throw unauthenticated();
  return req.user;
}
