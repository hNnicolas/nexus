import { defineConfig, devices } from "@playwright/test";

// Port dédié : les E2E ne réutilisent jamais un serveur de développement (3400).
const WEB = "http://localhost:3410";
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
        webServer: {
          command: "pnpm exec next start --port 3410",
          url: WEB,
          env: { DATABASE_URL: TEST_DATABASE_URL, RATE_LIMIT_SECRET: "e2e-rate-limit-secret-0123456789abcdef" },
          timeout: 120_000,
        },
      }),
});
