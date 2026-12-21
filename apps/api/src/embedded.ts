import type { FastifyInstance } from "fastify";
import { buildApp } from "./app";
import { createDb } from "./db";
import { loadEnv } from "./env";
import { inlineReplay } from "./runs/replay";

let instance: Promise<FastifyInstance> | null = null;

/**
 * L'API exécutée dans le processus du site (fonctions serverless) : une instance par processus, réutilisée.
 * Le rejeu tourne dans le thread courant ; le serveur autonome (`server.ts`) le délègue à un pool de workers.
 */
export function getEmbeddedApi(): Promise<FastifyInstance> {
  instance ??= (async () => {
    const env = loadEnv();
    const app = await buildApp({ db: createDb(env.DATABASE_URL), env, replay: inlineReplay });
    await app.ready();
    return app;
  })().catch((err: unknown) => {
    instance = null;
    throw err;
  });
  return instance;
}
