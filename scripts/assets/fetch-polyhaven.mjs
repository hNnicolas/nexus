// Télécharge les assets Poly Haven (CC0) listés dans assets/sources.json, avec contrôle md5.
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { CACHE, download, getJson, loadSources } from "./lib.mjs";

const TEXTURE_MAPS = { Diffuse: "diff", nor_gl: "nor", Rough: "rough" };

async function fetchAsset(asset) {
  const dir = join(CACHE, "polyhaven", asset.id);
  const info = await getJson(`https://api.polyhaven.com/info/${asset.id}`);
  const files = await getJson(`https://api.polyhaven.com/files/${asset.id}`);
  const results = [];

  if (asset.kind === "hdri") {
    const f = files.hdri[asset.resolution].hdr;
    results.push(await download(f.url, join(dir, `${asset.id}.hdr`), f.md5));
  } else if (asset.kind === "texture") {
    for (const [map, suffix] of Object.entries(TEXTURE_MAPS)) {
      const f = files[map]?.[asset.resolution]?.jpg;
      if (!f) continue;
      results.push(await download(f.url, join(dir, `${asset.id}_${suffix}.jpg`), f.md5));
    }
  } else if (asset.kind === "model") {
    const f = files.gltf[asset.resolution].gltf;
    results.push(await download(f.url, join(dir, `${asset.id}.gltf`), f.md5));
    for (const [rel, inc] of Object.entries(f.include ?? {})) {
      results.push(await download(inc.url, join(dir, rel), inc.md5));
    }
    // La variante glTF livre la diffuse en JPG : la transparence (feuillages) est dans une carte séparée.
    const alpha = files.Alpha?.[asset.resolution]?.jpg;
    if (alpha) results.push(await download(alpha.url, join(dir, `${asset.id}_alpha.jpg`), alpha.md5));
  }

  const meta = {
    id: asset.id,
    name: info.name,
    authors: Object.keys(info.authors ?? {}),
    license: "CC0 1.0",
    url: `https://polyhaven.com/a/${asset.id}`,
    polycount: info.polycount ?? null,
  };
  await writeFile(join(dir, "meta.json"), JSON.stringify(meta, null, 2));
  return results;
}

const sources = (await loadSources()).filter((a) => a.source === "polyhaven");
for (const asset of sources) {
  try {
    const r = await fetchAsset(asset);
    console.log(`✓ ${asset.id} (${r.filter((x) => x === "downloaded").length} nouveaux fichiers)`);
  } catch (err) {
    console.error(`✗ ${asset.id}: ${err.message}`);
    process.exitCode = 1;
  }
}
