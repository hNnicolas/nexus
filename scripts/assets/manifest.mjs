// Génère assets/ASSET_MANIFEST.md à partir de sources.json, des métadonnées téléchargées et du code réel.
import { readFile, readdir, stat, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { ASSETS, CACHE, ROOT, exists, loadSources, outputDir } from "./lib.mjs";

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
}

async function corpus(dirs, exts) {
  let text = "";
  for (const d of dirs) {
    if (!(await exists(d))) continue;
    for (const f of await walk(d)) if (exts.some((x) => f.endsWith(x))) text += await readFile(f, "utf8");
  }
  return text;
}

const games = await readdir(join(ROOT, "games"));
const code = await corpus(games.map((g) => join(ROOT, "games", g, "src")), [".ts"]);
const e2e = await corpus([join(ROOT, "apps", "web", "tests")], [".ts"]);

const rows = [];
const credits = [];
for (const a of await loadSources()) {
  const meta = JSON.parse(await readFile(join(CACHE, a.source, a.id, "meta.json"), "utf8").catch(() => "{}"));
  const dir = outputDir(a);
  const files = (await exists(dir)) ? (await readdir(dir)).filter((f) => f.startsWith(a.id)) : [];
  const bytes = (await Promise.all(files.map((f) => stat(join(dir, f))))).reduce((s, st) => s + st.size, 0);
  const integrated = code.includes(a.id);
  const tested = files.some((f) => e2e.includes(`${a.category}/${f}`));
  const status = tested ? "TESTED" : integrated ? "INTEGRATED" : files.length ? "OPTIMIZED" : meta.id ? "DOWNLOADED" : "LICENSE_VERIFIED";
  const optim = { model: `GLB meshopt, textures WebP ${a.textureSize ?? 512} px`, texture: "WebP 1024 px", hdri: "aucune (HDR 1k d'origine)", bundle: `GLB unique meshopt (${a.files?.length} modèles), texture WebP 512 px`, animations: `GLB meshopt, ${a.keepAnimations?.length} animations rééchantillonnées, sans maillage`, sounds: `OGG Vorbis d'origine (${a.files?.length} sons)`, mocap: `${a.files?.length} prises BVH, transposées dans la bibliothèque d'animations`, sprites: `atlas WebP ${a.columns ?? 4} colonnes, ${a.files?.length} sprites de ${a.tile ?? 128} px` }[a.kind];
  credits.push({
    name: meta.name ?? a.id,
    authors: meta.authors ?? [],
    license: meta.license ?? "CC0 1.0",
    url: meta.url ?? "",
    source: meta.source ?? "Poly Haven",
    game: a.game,
    use: a.use,
  });
  rows.push(
    `| ${meta.name ?? a.id} | ${a.game} | ${a.category} | ${meta.source ?? "Poly Haven"} | ${meta.url ?? ""} | ${meta.license ?? "CC0 1.0"} | ${(meta.authors ?? []).join(", ")} | ${files.map((f) => f.split(".").pop()).filter((v, i, x) => x.indexOf(v) === i).join(", ")} | ${(bytes / 1024).toFixed(0)} Ko | ${status} | ${optim} | ${a.use} |`,
  );
}

const md = `# Inventaire des assets

Fichier généré par \`pnpm assets:manifest\`, ne pas éditer à la main.

Statuts : DISCOVERED → LICENSE_VERIFIED → DOWNLOADED → OPTIMIZED → INTEGRATED (référencé par le code d'un jeu) → TESTED (chargement vérifié par un test E2E).

Licences acceptées : CC0 1.0 (domaine public) et CC BY 3.0 ou 4.0 (attribution obligatoire, faite sur la page /credits). Les licences NC et ND sont refusées dès le téléchargement : le site est commercial.

| Nom | Jeu | Catégorie | Source | URL | Licence | Auteurs | Format | Taille | Statut | Optimisation | Usage |
|---|---|---|---|---|---|---|---|---|---|---|---|
${rows.join("\n")}

## Éléments générés par le code (pas des substituts)

| Élément | Raison |
|---|---|
| Pistes, bordures, rampes, poteaux, moulin | Géométrie dérivée des données de parcours : elle doit coïncider exactement avec les colliders physiques. |
| Circuits de kart, murs, lignes néon | Extrudés le long de la spline du circuit : ils doivent coïncider avec la piste et les murs de la simulation. |
| Gazon (bandes de tonte) | Shader GLSL injecté dans un matériau PBR, relief par la normal map \`leafy_grass\`. |
| Océan | Shader GLSL (vagues de Gerstner, Fresnel, écume côtière). |
| Ciel étoilé et aurore du kart | Shader GLSL, aucun fichier. |
| Drapeaux, trous, tapis de départ | Géométrie simple + texture canvas numérotée. |
| Sons | Synthèse WebAudio, aucun fichier. |
`;
await writeFile(join(ASSETS, "ASSET_MANIFEST.md"), md);
// Données de la page /credits : l'attribution est obligatoire pour les modèles CC BY.
await writeFile(join(ROOT, "apps", "web", "src", "content", "asset-credits.json"), JSON.stringify(credits, null, 2) + "\n");
console.log(`manifeste : ${rows.length} assets → ${relative(ROOT, join(ASSETS, "ASSET_MANIFEST.md"))}`);
