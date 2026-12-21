import type { Db } from "../db";

export const STALE_RUN_MS = 24 * 3_600_000;

/** Parties ouvertes puis abandonnées (ou bloquées en validation après un arrêt du serveur) : supprimées après 24 h. */
export async function purgeStaleRuns(db: Db, now = Date.now()): Promise<number> {
  const { count } = await db.run.deleteMany({
    where: { status: { in: ["OPEN", "VALIDATING"] }, startedAt: { lt: new Date(now - STALE_RUN_MS) } },
  });
  return count;
}
