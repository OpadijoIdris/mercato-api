import prisma from './prisma.js';

// The client handed to repositories inside a transaction. Derived from the configured client so
// it keeps the global `omit: password`.
export type Tx = Omit<
  typeof prisma,
  '$connect' | '$disconnect' | '$on' | '$use' | '$extends' | '$transaction'
>;

// Runs `work` in one transaction while holding a lock on the user's row, so changes to the same
// user's sessions or status happen one at a time. Without it, a refresh already in flight could
// insert a token that a concurrent logout or deactivation never saw.
//
// Throwing rolls everything back. To keep a write AND report a failure (e.g. revoke a stolen
// session, then 401), return the outcome and throw after this resolves.
export function withUserLock<T>(userId: string, work: (tx: Tx) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
    return work(tx);
  });
}
