import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

type Run = (seeds: number[]) => Promise<unknown>;
const SEEDS = [1, 2];
let code = "";
let reference: unknown;

test.beforeAll(async () => {
  const out = await build({
    entryPoints: [fileURLToPath(new URL("./support/determinism-harness.ts", import.meta.url))],
    bundle: true,
    format: "iife",
    platform: "browser",
    write: false,
    logLevel: "silent",
  });
  code = out.outputFiles[0]!.text;
  new Function(code)();
  reference = await (globalThis as unknown as { nexusDeterminism: Run }).nexusDeterminism(SEEDS);
});

test("physics replays identically in Node and in this browser engine @engines", async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await page.goto("about:blank");
  await page.addScriptTag({ content: code });
  const result = await page.evaluate((seeds) => (globalThis as unknown as { nexusDeterminism: Run }).nexusDeterminism(seeds), SEEDS);
  expect(result, `${browserName} diverge de Node`).toEqual(reference);
});
