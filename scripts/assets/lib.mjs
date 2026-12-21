import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const ASSETS = join(ROOT, "assets");
export const CACHE = join(ASSETS, ".cache");
export const UA = "nexus-asset-pipeline/0.1";

export async function loadSources() {
  return JSON.parse(await readFile(join(ASSETS, "sources.json"), "utf8")).assets;
}

export async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

export async function getJson(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

export async function download(url, dest, md5) {
  if (await exists(dest)) return "cached";
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (md5) {
    const got = createHash("md5").update(buf).digest("hex");
    if (got !== md5) throw new Error(`md5 mismatch for ${url}`);
  }
  await mkdir(dirname(dest), { recursive: true });
  await writeFile(dest, buf);
  return "downloaded";
}

export function outputDir(asset) {
  return join(ASSETS, asset.game, asset.category);
}
