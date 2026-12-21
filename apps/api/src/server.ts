import { buildApp } from "./app";
import { createDb } from "./db";
import { loadEnv } from "./env";
import { createReplayPool } from "./runs/replay-pool";

const env = loadEnv();
const db = createDb(env.DATABASE_URL);
const replay = createReplayPool();
const app = await buildApp({ db, env, replay }, { logger: { level: env.NODE_ENV === "production" ? "info" : "debug" } });

const shutdown = async () => {
  await app.close();
  await replay.close();
  await db.$disconnect();
  process.exit(0);
};
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);

await app.listen({ port: env.PORT, host: env.HOST });
