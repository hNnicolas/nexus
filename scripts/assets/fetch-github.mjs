// Télécharge les packs CC0 publiés sur GitHub (Kenney, KayKit), épinglés sur un commit.
import { readFile, writeFile } from "node:fs/promises";
import { join, posix } from "node:path";
import { CACHE, download, loadSources } from "./lib.mjs";

const raw = (asset, path) =>
  `https://raw.githubusercontent.com/${asset.repo}/${asset.commit}/${path.split("/").map(encodeURIComponent).join("/")}`;

async function fetchAsset(asset) {
  const dir = join(CACHE, "github", asset.id);
  const results = [];
  for (const file of asset.files) {
    const dest = join(dir, file);
    results.push(await download(raw(asset, posix.join(asset.dir, file)), dest));
    // Un .gltf, et parfois un .glb (kits Kenney récents), référence buffers et textures par URI relative.
    if (file.endsWith(".gltf") || file.endsWith(".glb")) {
      const bytes = await readFile(dest);
      const gltf = file.endsWith(".glb") ? JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString("utf8")) : JSON.parse(bytes.toString("utf8"));
      for (const { uri } of [...(gltf.buffers ?? []), ...(gltf.images ?? [])]) {
        if (!uri || uri.startsWith("data:")) continue;
        const rel = posix.join(posix.dirname(file), decodeURIComponent(uri));
        results.push(await download(raw(asset, posix.join(asset.dir, rel)), join(dir, rel)));
      }
    }
  }
  results.push(await download(raw(asset, asset.licenseFile), join(dir, "LICENSE.txt")));
  const license = await readFile(join(dir, "LICENSE.txt"), "utf8");
  if (!/Creative Commons Zero|CC0/i.test(license)) throw new Error("licence CC0 introuvable dans le fichier de licence");

  const meta = { id: asset.id, name: asset.name, authors: asset.authors, license: "CC0 1.0", url: asset.url, source: asset.sourceName };
  await writeFile(join(dir, "meta.json"), JSON.stringify(meta, null, 2));
  return results;
}

const sources = (await loadSources()).filter((a) => a.source === "github");
for (const asset of sources) {
  try {
    const r = await fetchAsset(asset);
    console.log(`✓ ${asset.id} (${r.filter((x) => x === "downloaded").length} nouveaux fichiers)`);
  } catch (err) {
    console.error(`✗ ${asset.id}: ${err.message}`);
    process.exitCode = 1;
  }
}
