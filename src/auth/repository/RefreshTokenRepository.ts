import prisma from '../../database/prisma.js';
import type { Tx } from '../../database/transaction.js';
import type { ClientInfo, RefreshToken } from '../models/Auth.js';

interface NewRefreshToken extends ClientInfo {
  userId: string;
  tokenHash: string;
  familyId: string;
  expiresAt: Date;
}

const findByHash = (tokenHash: string, tx: Tx = prisma): Promise<RefreshToken | null> =>
  tx.refreshToken.findUnique({ where: { tokenHash } });

const create = async (values: NewRefreshToken, tx: Tx): Promise<void> => {
  await tx.refreshToken.create({ data: values });
};

// Atomic "use once": true only for the caller that actually revoked a live token.
async function consume(id: string, now: Date, tx: Tx): Promise<boolean> {
  const { count } = await tx.refreshToken.updateMany({
    where: { id, revokedAt: null, expiresAt: { gt: now } },
    data: { revokedAt: now },
  });
  return count === 1;
}

const revokeFamily = async (familyId: string, tx: Tx): Promise<void> => {
  await tx.refreshToken.updateMany({
    where: { familyId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
};

// Ends every session the user has (deactivation, reset, delete).
const revokeAllForUser = async (userId: string, tx: Tx): Promise<void> => {
  await tx.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
};

export default { findByHash, create, consume, revokeFamily, revokeAllForUser };
