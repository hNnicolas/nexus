// Vérifie que chaque asset référencé existe et respecte le budget de taille.
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { exists, loadSources, outputDir } from "./lib.mjs";

const BUDGET_KB = { model: 500, texture: 1200, hdri: 1500, bundle: 900 };
let failed = false;
for (const a of await loadSources()) {
  const dir = outputDir(a);
  const files = (await exists(dir)) ? (await readdir(dir)).filter((f) => f.startsWith(a.id)) : [];
  if (!files.length) {
    console.error(`✗ ${a.id} : manquant (lancer pnpm assets:fetch && pnpm assets:optimize)`);
    failed = true;
    continue;
  }
  const kb = (await Promise.all(files.map((f) => stat(join(dir, f))))).reduce((s, st) => s + st.size, 0) / 1024;
  const over = kb > BUDGET_KB[a.kind];
  console.log(`${over ? "✗" : "✓"} ${a.id} ${kb.toFixed(0)} Ko / ${BUDGET_KB[a.kind]} Ko`);
  failed ||= over;
}
process.exit(failed ? 1 : 0);
