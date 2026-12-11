import { randomUUID } from 'node:crypto';
import config from '../../config/env.js';
import { withUserLock, type Tx } from '../../database/transaction.js';
import { UserStatus } from '../../user/constants/UserStatus.js';
import type { User } from '../../user/models/User.js';
import UserRepository from '../../user/repository/UserRepository.js';
import AppError from '../../util/AppError.js';
import jwt from '../../util/jwt.js';
import opaqueToken from '../../util/opaqueToken.js';
import type { AuthResult, ClientInfo, TokenPair } from '../models/Auth.js';
import RefreshTokenRepository from '../repository/RefreshTokenRepository.js';

const DAY_MS = 24 * 60 * 60 * 1000;

// A token replayed this soon after being used is most likely a second tab or a network retry, so
// it is refused without ending the session. Later than this, it is treated as stolen.
const REUSE_GRACE_MS = 10_000;

const invalidToken = (): AppError => new AppError(401, 'Invalid or expired refresh token');
const notActive = (): AppError => new AppError(403, 'Account not active');

async function issue(user: User, familyId: string, client: ClientInfo, tx: Tx): Promise<TokenPair> {
  const refreshToken = opaqueToken.generate();
  await RefreshTokenRepository.create(
    {
      ...client,
      userId: user.id,
      tokenHash: opaqueToken.hash(refreshToken),
      familyId,
      expiresAt: new Date(Date.now() + config.refreshTokenTtlDays * DAY_MS),
    },
    tx,
  );
  return {
    accessToken: jwt.sign(user.id, user.role),
    refreshToken,
    expiresIn: config.jwtAccessTtl,
  };
}

// Starts a session for a user whose credentials were just verified. Status is re-read under the
// lock: the account may have been deactivated while the password was being checked.
async function startSession(userId: string, client: ClientInfo): Promise<AuthResult> {
  return withUserLock(userId, async (tx) => {
    const current = await UserRepository.findById(userId, tx);
    if (current?.status !== UserStatus.ACTIVE) throw notActive();
    return openSession(userId, client, tx);
  });
}

// Records the login and issues a new token pair, inside a transaction that already holds the
// user's lock and has checked they may sign in.
async function openSession(userId: string, client: ClientInfo, tx: Tx): Promise<AuthResult> {
  const user = await UserRepository.recordLogin(userId, tx);
  return { user, ...(await issue(user, randomUUID(), client, tx)) };
}

async function refresh(rawToken: string, client: ClientInfo): Promise<TokenPair> {
  const tokenHash = opaqueToken.hash(rawToken);
  const known = await RefreshTokenRepository.findByHash(tokenHash);
  if (!known) throw invalidToken();

  // Failures are returned, not thrown: throwing would roll back the family revocation.
  const outcome = await withUserLock(known.userId, async (tx) => {
    const user = await UserRepository.findById(known.userId, tx);
    if (!user) return invalidToken();
    if (user.status !== UserStatus.ACTIVE) return notActive();

    const now = new Date();
    if (await RefreshTokenRepository.consume(known.id, now, tx)) {
      return issue(user, known.familyId, client, tx);
    }

    // Already used, or expired. Re-read it: `known` predates the lock.
    const token = await RefreshTokenRepository.findByHash(tokenHash, tx);
    if (token?.revokedAt && now.getTime() - token.revokedAt.getTime() > REUSE_GRACE_MS) {
      await RefreshTokenRepository.revokeFamily(known.familyId, tx);
    }
    return invalidToken();
  });

  if (outcome instanceof AppError) throw outcome;
  return outcome;
}

// Ends the whole session (every token descended from the login). Silent for an unknown token, so
// logging out twice is harmless.
async function endSession(rawToken: string): Promise<void> {
  const token = await RefreshTokenRepository.findByHash(opaqueToken.hash(rawToken));
  if (!token) return;
  await withUserLock(token.userId, (tx) => RefreshTokenRepository.revokeFamily(token.familyId, tx));
}

export default { startSession, openSession, refresh, endSession };
