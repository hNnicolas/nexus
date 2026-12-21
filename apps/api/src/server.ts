import { buildApp } from "./app";
import { createDb } from "./db";
import { loadEnv } from "./env";
import { purgeStaleRuns } from "./runs/purge";
import { createReplayPool } from "./runs/replay-pool";

const env = loadEnv();
const db = createDb(env.DATABASE_URL);
const replay = createReplayPool();
const app = await buildApp({ db, env, replay }, {
  logger: {
    level: env.NODE_ENV === "production" ? "info" : "debug",
    // Aucune adresse IP dans les journaux : le rate limit ne la garde qu'en mémoire, une minute.
    serializers: { req: (req: { method: string; url: string }) => ({ method: req.method, url: req.url }) },
  },
});

const purge = () =>
  purgeStaleRuns(db)
    .then((count) => count && app.log.info({ count }, "stale runs purged"))
    .catch((err: unknown) => app.log.error({ err }, "stale run purge failed"));
const purgeTimer = setInterval(purge, 3_600_000);
purgeTimer.unref();

const shutdown = async () => {
  clearInterval(purgeTimer);
  await app.close();
  await replay.close();
  await db.$disconnect();
  process.exit(0);
};
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);

await app.listen({ port: env.PORT, host: env.HOST });
void purge();
