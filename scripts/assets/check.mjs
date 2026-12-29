// Vérifie que chaque asset référencé existe et respecte le budget de taille.
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { exists, loadSources, outputDir } from "./lib.mjs";

const BUDGET_KB = { model: 500, texture: 1200, hdri: 1500, bundle: 900, animations: 900, sprites: 300, sounds: 250 };
let failed = false;
for (const a of await loadSources()) {
  if (a.kind === "mocap") continue;
  const dir = outputDir(a);
  // Fichier exact pour un modèle ; préfixe « id_ » pour les cartes d'une texture (diff, nor, rough).
  const own = (f) => f === `${a.id}.glb` || f === `${a.id}.hdr` || f === `${a.id}.webp` || ((a.kind === "texture" || a.kind === "sounds") && f.startsWith(`${a.id}_`));
  const files = (await exists(dir)) ? (await readdir(dir)).filter(own) : [];
  if (!files.length) {
    console.error(`✗ ${a.id} : manquant (lancer pnpm assets:fetch && pnpm assets:optimize)`);
    failed = true;
    continue;
  }
  const kb = (await Promise.all(files.map((f) => stat(join(dir, f))))).reduce((s, st) => s + st.size, 0) / 1024;
  // Budget propre à un asset (décor principal d'un jeu), sinon celui de sa catégorie.
  const budget = a.maxKb ?? BUDGET_KB[a.kind];
  const over = kb > budget;
  console.log(`${over ? "✗" : "✓"} ${a.id} ${kb.toFixed(0)} Ko / ${budget} Ko`);
  failed ||= over;
}
process.exit(failed ? 1 : 0);
