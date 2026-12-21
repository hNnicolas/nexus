// Copie les assets optimisés (assets/<jeu>/...) vers apps/web/public/assets, sans le cache brut ni les manifestes.
import { cp, mkdir, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { ASSETS, ROOT } from "./lib.mjs";

const PUBLIC = join(ROOT, "apps", "web", "public", "assets");
const SERVED = /\.(glb|gltf|bin|webp|png|jpg|ktx2|hdr|ogg|mp3)$/i;

await rm(PUBLIC, { recursive: true, force: true });
await mkdir(PUBLIC, { recursive: true });
let count = 0;
for (const entry of await readdir(ASSETS, { withFileTypes: true })) {
  if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
  await cp(join(ASSETS, entry.name), join(PUBLIC, entry.name), {
    recursive: true,
    filter: (src) => {
      const ok = !src.includes(".cache") && (!/\.[a-z0-9]+$/i.test(src) || SERVED.test(src));
      if (ok && SERVED.test(src)) count++;
      return ok;
    },
  });
}
console.log(`assets: ${count} fichiers synchronisés vers apps/web/public/assets`);
