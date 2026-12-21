import { defineConfig, devices } from "@playwright/test";

// Port dédié : les E2E ne réutilisent jamais un serveur de développement (3400).
const WEB = "http://localhost:3410";
const REALTIME = process.env.E2E_REALTIME_URL;
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgresql://nexus:nexus@127.0.0.1:5441/nexus_test";

export default defineConfig({
  testDir: "tests",
  timeout: 90_000,
  // Les scénarios avec compte partagent la base de test.
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  // Les parties jouées dans le jeu rendu demandent un vrai GPU : le WebGL logiciel des runners les ralentit ~20×.
  ...(process.env.CI ? { grepInvert: /@gpu/ } : {}),
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  globalSetup: "./tests/global-setup.ts",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? WEB,
    // Metal sur macOS ; SwiftShader (WebGL logiciel) sur les runners Linux sans GPU.
    launchOptions: { args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] },
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1600, height: 900 } } },
    { name: "mobile", use: { ...devices["Pixel 7"] }, grep: /@responsive/ },
    // Le classement suppose une physique identique partout : chaque moteur rejoue les mêmes parties que Node.
    { name: "firefox", use: { ...devices["Desktop Firefox"], launchOptions: {} }, grep: /@engines/ },
    // Le WebKit de Playwright ne démarre plus sur macOS 14 : il est vérifié en CI (Linux).
    ...(process.env.CI ? [{ name: "webkit", use: { ...devices["Desktop Safari"], launchOptions: {} }, grep: /@engines/ }] : []),
  ],
  ...(process.env.E2E_BASE_URL
    ? {}
    : {
        webServer: [
          {
            command: "pnpm exec next start --port 3410",
            url: WEB,
            env: { DATABASE_URL: TEST_DATABASE_URL, RATE_LIMIT_SECRET: "e2e-rate-limit-secret-0123456789abcdef" },
            timeout: 120_000,
          },
          // Salles en ligne : le site doit avoir été construit avec NEXT_PUBLIC_REALTIME_URL égal à cette URL.
          ...(REALTIME
            ? [
                {
                  command: `pnpm --filter @nexus/realtime exec wrangler dev --port ${new URL(REALTIME).port} --var ALLOWED_ORIGINS:${WEB}`,
                  url: `${REALTIME}/health`,
                  env: { WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true" },
                  timeout: 120_000,
                },
              ]
            : []),
        ],
      }),
});
