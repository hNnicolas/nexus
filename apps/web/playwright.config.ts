import { defineConfig, devices } from "@playwright/test";

// Ports dédiés : les E2E ne réutilisent jamais un serveur de développement (3400/3401).
const WEB = "http://localhost:3410";
const API_PORT = 3411;
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgresql://nexus:nexus@127.0.0.1:5441/nexus_test";

export default defineConfig({
  testDir: "tests",
  timeout: 90_000,
  // Les scénarios avec compte partagent la base de test.
  workers: 1,
  globalSetup: "./tests/global-setup.ts",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? WEB,
    launchOptions: { args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] },
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1600, height: 900 } } },
    { name: "mobile", use: { ...devices["Pixel 7"] }, grep: /@responsive/ },
  ],
  ...(process.env.E2E_BASE_URL
    ? {}
    : {
        webServer: [
          {
            command: "pnpm --filter @nexus/api start",
            url: `http://127.0.0.1:${API_PORT}/health`,
            env: { PORT: String(API_PORT), DATABASE_URL: TEST_DATABASE_URL, WEB_ORIGIN: WEB, NODE_ENV: "production" },
            timeout: 30_000,
          },
          {
            command: "pnpm exec next start --port 3410",
            url: WEB,
            env: { API_URL: `http://127.0.0.1:${API_PORT}` },
            timeout: 120_000,
          },
        ],
      }),
});
