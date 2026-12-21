import { execSync } from "node:child_process";

/** Base de test vierge, schéma à jour : les classements testés ne dépendent d'aucune partie précédente. */
export default function setup() {
  if (process.env.E2E_BASE_URL) return;
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://nexus:nexus@127.0.0.1:5441/nexus_test";
  const env = { ...process.env, DATABASE_URL: url };
  execSync("pnpm --filter @nexus/api exec prisma migrate deploy", { env, stdio: "pipe" });
  execSync(`docker compose exec -T db psql -U nexus -d nexus_test -qc "TRUNCATE runs, sessions, users, rate_limits CASCADE"`, { stdio: "pipe" });
}
