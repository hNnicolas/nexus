import { execSync } from "node:child_process";

/** Base de test vierge, schéma à jour : les classements testés ne dépendent d'aucune partie précédente. */
export default function setup() {
  if (process.env.E2E_BASE_URL) return;
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://nexus:nexus@127.0.0.1:5441/nexus_test";
  // Les deux variables : prisma.config.ts préfère DATABASE_URL_UNPOOLED, qui ne doit jamais viser une autre base.
  const env = { ...process.env, DATABASE_URL: url, DATABASE_URL_UNPOOLED: url };
  execSync("pnpm --filter @nexus/api exec prisma migrate deploy", { env, stdio: "pipe" });
  execSync("pnpm --filter @nexus/api exec prisma db execute --stdin", {
    env,
    input: "TRUNCATE runs, sessions, users, rate_limits CASCADE",
    stdio: ["pipe", "pipe", "pipe"],
  });
}
