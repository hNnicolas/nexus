import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // `prisma generate` n'a pas besoin de base : l'URL n'est exigée que par les migrations.
  datasource: { url: process.env.DATABASE_URL ?? "postgresql://localhost/unset" },
});
