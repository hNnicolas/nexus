// Télécharge les archives publiées par leur auteur (base de mocap ACCAD…), vérifiées par empreinte MD5, et en extrait les fichiers listés.
import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { CACHE, download, exists, loadSources } from "./lib.mjs";

const run = promisify(execFile);
const ALLOWED = ["CC0 1.0", "CC BY 3.0", "CC BY 4.0"];

async function fetchAsset(asset) {
  if (!ALLOWED.includes(asset.license)) throw new Error(`licence refusée : ${asset.license}`);
  const dir = join(CACHE, "archive", asset.id);
  const zip = join(dir, asset.archive.split("/").pop());
  const got = await download(asset.archive, zip, asset.md5);
  await mkdir(join(dir, "files"), { recursive: true });
  const missing = [];
  for (const f of asset.files) if (!(await exists(join(dir, "files", f)))) missing.push(f);
  if (missing.length) await run("unzip", ["-o", "-j", "-q", zip, ...missing, "-d", join(dir, "files")]);
  const meta = { id: asset.id, name: asset.name, authors: asset.authors, license: asset.license, url: asset.url, source: asset.sourceName };
  await writeFile(join(dir, "meta.json"), JSON.stringify(meta, null, 2));
  return got;
}

const sources = (await loadSources()).filter((a) => a.source === "archive");
for (const asset of sources) {
  try {
    console.log(`✓ ${asset.id} (${await fetchAsset(asset)})`);
  } catch (err) {
    console.error(`✗ ${asset.id}: ${err.message}`);
    process.exitCode = 1;
  }
}
