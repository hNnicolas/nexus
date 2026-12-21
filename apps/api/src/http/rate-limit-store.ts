import { createHmac } from "node:crypto";
import type { Db } from "../db";

interface IncrResult {
  current: number;
  ttl: number;
}
type Callback = (err: Error | null, result?: IncrResult) => void;

interface Row {
  count: number;
  ttl: number;
}

/**
 * Store Postgres pour @fastify/rate-limit : un seul UPSERT atomique par requête limitée.
 * Indispensable en serverless, où chaque instance aurait sinon son propre compteur.
 */
export function createPgRateLimitStore(db: Db, secret: string) {
  const hash = (key: string) => createHmac("sha256", secret).update(key).digest("base64url");

  return class PgRateLimitStore {
    constructor(
      _options: unknown,
      private readonly prefix = "",
    ) {}

    incr(key: string, cb: Callback, timeWindow: number) {
      db.$queryRaw<Row[]>`
        INSERT INTO rate_limits (key, count, reset_at)
        VALUES (${hash(this.prefix + key)}, 1, now() + ${timeWindow} * interval '1 millisecond')
        ON CONFLICT (key) DO UPDATE SET
          count = CASE WHEN rate_limits.reset_at <= now() THEN 1 ELSE rate_limits.count + 1 END,
          reset_at = CASE WHEN rate_limits.reset_at <= now() THEN EXCLUDED.reset_at ELSE rate_limits.reset_at END
        RETURNING count, GREATEST(0, CEIL(EXTRACT(EPOCH FROM reset_at - now()) * 1000))::int AS ttl`
        .then(([row]) => cb(null, { current: row!.count, ttl: row!.ttl }))
        .catch((err: Error) => cb(err));
    }

    child(routeOptions: { routeInfo: { method: string; url: string } }) {
      return new PgRateLimitStore(undefined, `${this.prefix}${routeOptions.routeInfo.method}${routeOptions.routeInfo.url}:`);
    }
  };
}

export async function purgeExpiredRateLimits(db: Db): Promise<number> {
  return db.$executeRaw`DELETE FROM rate_limits WHERE reset_at < now()`;
}
