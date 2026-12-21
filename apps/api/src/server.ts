import { buildApp } from "./app";
import { createDb } from "./db";
import { loadEnv } from "./env";
import { purgeExpired } from "./runs/purge";
import { createReplayPool } from "./runs/replay-pool";

const env = loadEnv();
const db = createDb(env.DATABASE_URL);
const replay = createReplayPool();
const app = await buildApp({ db, env, replay });

const purge = () =>
  purgeExpired(db)
    .then((counts) => app.log.info(counts, "purge done"))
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
