import prisma from '../../database/prisma.js';
import type { Tx } from '../../database/transaction.js';
import type { ActivationKey } from '../models/Auth.js';

const findByHash = (keyHash: string): Promise<ActivationKey | null> =>
  prisma.activationKey.findUnique({ where: { keyHash } });

// Atomic "use once": true only for the caller whose update marked a live key used. Two concurrent
// activations with the same key can't both get true, because the second sees usedAt already set.
async function consume(id: string, now: Date, tx: Tx): Promise<boolean> {
  const { count } = await tx.activationKey.updateMany({
    where: { id, usedAt: null, expiresAt: { gt: now } },
    data: { usedAt: now },
  });
  return count === 1;
}

// Makes every key the user hasn't used yet stop working.
const invalidateUnused = async (userId: string, tx: Tx): Promise<void> => {
  await tx.activationKey.updateMany({
    where: { userId, usedAt: null },
    data: { usedAt: new Date() },
  });
};

const create = async (
  values: { userId: string; keyHash: string; expiresAt: Date },
  tx: Tx,
): Promise<void> => {
  await tx.activationKey.create({ data: values });
};

export default { findByHash, consume, invalidateUnused, create };
