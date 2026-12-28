// Télécharge les modèles Sketchfab listés dans assets/sources.json (API de téléchargement, jeton personnel).
// Seules les licences CC0 et CC BY sont acceptées : NC et ND sont incompatibles avec un site commercial.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { CACHE, UA, download, exists, loadSources } from "./lib.mjs";

const ALLOWED = { "CC0 Public Domain": "CC0 1.0", "CC Attribution": "CC BY 4.0" };
const token = process.env.SKETCHFAB_API_TOKEN;

async function api(path, auth) {
  const res = await fetch(`https://api.sketchfab.com/v3${path}`, {
    headers: { "User-Agent": UA, ...(auth && { Authorization: `Token ${token}` }) },
  });
  if (!res.ok) throw new Error(`${res.status} ${path}`);
  return res.json();
}

async function fetchAsset(asset) {
  const dir = join(CACHE, "sketchfab", asset.id);
  const info = await api(`/models/${asset.uid}`, !!token);
  const license = ALLOWED[info.license?.label];
  if (!license) throw new Error(`licence refusée : ${info.license?.label ?? "inconnue"}`);

  const meta = {
    id: asset.id,
    name: info.name,
    authors: [info.user?.displayName || info.user?.username],
    license,
    url: info.viewerUrl ?? `https://sketchfab.com/3d-models/${asset.uid}`,
    authorUrl: info.user?.profileUrl,
    source: "Sketchfab",
    polycount: info.faceCount ?? null,
  };
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "meta.json"), JSON.stringify(meta, null, 2));

  const dest = join(dir, `${asset.id}.glb`);
  if (await exists(dest)) return ["cached"];
  if (!token) throw new Error("SKETCHFAB_API_TOKEN manquant (jeton personnel : sketchfab.com/settings/password)");
  const links = await api(`/models/${asset.uid}/download`, true);
  if (!links.glb?.url) throw new Error("pas de GLB proposé au téléchargement");
  return [await download(links.glb.url, dest)];
}

// Ids en argument : ne télécharge que ceux-là.
const only = process.argv.slice(2);
const sources = (await loadSources()).filter((a) => a.source === "sketchfab" && (!only.length || only.includes(a.id)));
for (const asset of sources) {
  try {
    const r = await fetchAsset(asset);
    console.log(`✓ ${asset.id} (${r.filter((x) => x === "downloaded").length} nouveau fichier)`);
  } catch (err) {
    console.error(`✗ ${asset.id}: ${err.message}`);
    process.exitCode = 1;
  }
}
