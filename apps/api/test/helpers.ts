import { loadRapier, TROPICAL_ISLAND, replayRound, type CourseDef, type RoundProof } from "@nexus/mini-golf-world/headless";
import { playBot } from "@nexus/mini-golf-world/testing";
import { buildApp } from "../src/app";
import { createDb } from "../src/db";
import { loadEnv } from "../src/env";
import { inlineReplay } from "../src/runs/replay";

export const WEB_ORIGIN = "http://localhost:3400";

export const CRON_SECRET = "test-cron-secret-0123456789";

export async function createTestApp({ rateLimit = false } = {}) {
  const env = loadEnv({ ...process.env, NODE_ENV: "test", DATABASE_URL: process.env.TEST_DATABASE_URL, WEB_ORIGIN, CRON_SECRET });
  const db = createDb(env.DATABASE_URL);
  const app = await buildApp({ db, env, replay: inlineReplay, rateLimit });
  return { app, db };
}

export async function resetDb(db: ReturnType<typeof createDb>) {
  await db.$executeRawUnsafe("TRUNCATE runs, sessions, users, rate_limits CASCADE");
}

export function sessionCookie(res: { cookies: { name: string; value: string }[] }): string {
  const c = res.cookies.find((x) => x.name === "nexus_session");
  if (!c) throw new Error("no session cookie");
  return `nexus_session=${c.value}`;
}

/** Partie de bot accompagnée du score que le serveur doit retrouver. */
export async function botRound(seed: number, course: CourseDef = TROPICAL_ISLAND): Promise<{ proof: RoundProof; score: number }> {
  const R = await loadRapier();
  const proof = playBot(R, course, seed);
  const verdict = replayRound(R, course, proof, { maxTicks: Infinity, maxShots: Infinity });
  if (!verdict.ok) throw new Error("bot round invalid");
  return { proof, score: verdict.strokes };
}
