// Optimise le cache brut vers assets/<jeu>/<catégorie>/ : GLB meshopt + textures WebP.
import { copyFile, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, mergeDocuments, meshopt, metalRough, prune, resample, simplify, textureCompress, unpartition, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";
import { ASSETS, CACHE, exists, loadSources, outputDir } from "./lib.mjs";

/** Budget triangles par modèle de décor : au-delà, simplification meshopt. */
const TRIANGLE_BUDGET = 6000;
const TEXTURE_SIZE = { model: 512, texture: 1024, bundle: 512 };

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
await MeshoptSimplifier.ready;

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });

function triangleCount(doc) {
  let n = 0;
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) {
      const idx = prim.getIndices();
      n += (idx ? idx.getCount() : prim.getAttribute("POSITION").getCount()) / 3;
    }
  return Math.round(n);
}

/** Réinjecte la carte alpha Poly Haven dans la diffuse et passe le matériau en découpe (MASK). */
async function restoreAlpha(doc, alphaPath) {
  if (!(await exists(alphaPath))) return false;
  const alpha = await sharp(alphaPath).greyscale().raw().toBuffer({ resolveWithObject: true });
  let merged = false;
  for (const mat of doc.getRoot().listMaterials()) {
    const tex = mat.getBaseColorTexture();
    if (!tex) continue;
    if (mat.getAlphaMode() === "OPAQUE") mat.setAlphaMode("MASK").setAlphaCutoff(0.5).setDoubleSided(true);
    const { width, height } = alpha.info;
    const rgba = await sharp(tex.getImage())
      .resize(width, height)
      .joinChannel(alpha.data, { raw: { width, height, channels: 1 } })
      .png()
      .toBuffer();
    tex.setImage(rgba).setMimeType("image/png");
    merged = true;
  }
  return merged;
}

// Retire les triangles peints d'une couleur de sommet donnée (mains fusionnées au maillage, par exemple).
function dropColoredTriangles(doc, colors, tolerance = 0.08) {
  const match = (v) => colors.some((c) => c.every((x, i) => Math.abs(v[i] - x) < tolerance));
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) {
      const color = prim.getAttribute("COLOR_0"), indices = prim.getIndices();
      if (!color || !indices) continue;
      const keep = [];
      for (let i = 0; i < indices.getCount(); i += 3) {
        const tri = [0, 1, 2].map((k) => indices.getScalar(i + k));
        if (!tri.every((j) => match(color.getElement(j, [])))) keep.push(...tri);
      }
      indices.setArray(new Uint32Array(keep));
    }
}

async function optimizeModel(asset, src, out) {
  // Fichier d'origine pour un modèle GitHub (`files`), nommé d'après l'identifiant sinon.
  const glb = join(src, asset.files?.[0] ?? `${asset.id}.glb`);
  const doc = await io.read((await exists(glb)) ? glb : join(src, `${asset.id}.gltf`));
  keepAnimations(doc, asset.keepAnimations);
  // Accessoires inutiles en jeu (arme d'un personnage qui se bat à mains nues…).
  for (const node of doc.getRoot().listNodes())
    if (asset.dropMeshes?.some((name) => node.getMesh()?.getName().includes(name) || node.getName().includes(name))) node.setMesh(null);
  if (asset.dropColors) dropColoredTriangles(doc, asset.dropColors);
  const foliage = await restoreAlpha(doc, join(src, `${asset.id}_alpha.jpg`));
  const before = triangleCount(doc);
  // Les feuillages sont des cartes à découpe alpha : les simplifier détruit UV et silhouettes.
  const ratio = foliage ? 1 : Math.min(1, (asset.triangles ?? TRIANGLE_BUDGET) / before);
  const textureSize = asset.textureSize ?? TEXTURE_SIZE.model;
  // Personnages : seule la première image de l'animation sert (pose figée en jeu).
  if (asset.pose) for (const anim of doc.getRoot().listAnimations()) freezeFirstFrame(anim);
  const steps = [dedup(), weld()];
  // three.js ne lit plus les matériaux spéculaire/brillance.
  if (doc.getRoot().listExtensionsUsed().some((e) => e.extensionName === "KHR_materials_pbrSpecularGlossiness")) steps.unshift(metalRough());
  // Tolérance d'erreur relevée pour les modèles très denses (scans, objets sculptés) qui n'atteindraient pas leur budget.
  if (ratio < 1) steps.push(simplify({ simplifier: MeshoptSimplifier, ratio, error: asset.simplifyError ?? 0.01 }));
  steps.push(
    prune(),
    textureCompress({ encoder: sharp, targetFormat: "webp", resize: [textureSize, textureSize] }),
    meshopt({ encoder: MeshoptEncoder, level: "medium" }),
  );
  await doc.transform(...steps);
  const file = join(out, `${asset.id}.glb`);
  await io.write(file, doc);
  return { files: [file], triangles: { before, after: triangleCount(doc) } };
}

/** Personnages : on ne garde que les animations jouées en jeu (liste vide : aucune). */
function keepAnimations(doc, keep) {
  if (!keep) return;
  for (const anim of doc.getRoot().listAnimations()) {
    if (keep.includes(anim.getName())) continue;
    // Canaux et échantillonneurs d'abord : sinon leurs données restent référencées et échappent au prune.
    for (const channel of anim.listChannels()) channel.dispose();
    // Les données de temps sont souvent partagées entre animations : prune ne retire que celles devenues orphelines.
    for (const sampler of anim.listSamplers()) sampler.dispose();
    anim.dispose();
  }
}

function freezeFirstFrame(anim) {
  for (const sampler of anim.listSamplers()) {
    const input = sampler.getInput();
    const output = sampler.getOutput();
    if (!input || !output) continue;
    const size = output.getElementSize() * (sampler.getInterpolation() === "CUBICSPLINE" ? 3 : 1);
    input.setArray(new Float32Array([input.getArray()[0]]));
    output.setArray(output.getArray().slice(0, size));
  }
}

/** Réunit plusieurs modèles d'un même pack dans un seul GLB : chacun devient un nœud racine nommé d'après son fichier, la texture commune n'est stockée qu'une fois. */
async function optimizeBundle(asset, src, out) {
  const doc = await io.read(join(src, asset.files[0]));
  doc.getRoot().listScenes().forEach((s, i) => i > 0 && s.dispose());
  const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
  const wrap = (d, sc, file) => {
    const node = d.createNode(file.split("/").pop().replace(/\.(glb|gltf)$/, ""));
    for (const child of sc.listChildren()) node.addChild(child);
    sc.addChild(node);
  };
  wrap(doc, scene, asset.files[0]);
  for (const file of asset.files.slice(1)) {
    const part = await io.read(join(src, file));
    const partScene = part.getRoot().getDefaultScene() ?? part.getRoot().listScenes()[0];
    wrap(part, partScene, file);
    const map = mergeDocuments(doc, part);
    const merged = map.get(partScene);
    for (const child of merged.listChildren()) scene.addChild(child);
    merged.dispose();
  }
  keepAnimations(doc, asset.keepAnimations);
  const before = triangleCount(doc);
  await doc.transform(
    unpartition(),
    dedup(),
    weld(),
    prune({ keepLeaves: true }),
    textureCompress({ encoder: sharp, targetFormat: "webp", resize: [TEXTURE_SIZE.bundle, TEXTURE_SIZE.bundle] }),
    meshopt({ encoder: MeshoptEncoder, level: "medium" }),
  );
  const file = join(out, `${asset.id}.glb`);
  await io.write(file, doc);
  return { files: [file], triangles: { before, after: triangleCount(doc) } };
}

/** Bibliothèque d'animations partagée : les clips de plusieurs fichiers sur un même squelette, sans maillage. */
async function optimizeAnimations(asset, src, out) {
  const doc = await io.read(join(src, asset.files[0]));
  const bones = new Map(doc.getRoot().listNodes().map((n) => [n.getName(), n]));
  for (const file of asset.files.slice(1)) {
    const part = await io.read(join(src, file));
    const map = mergeDocuments(doc, part);
    for (const anim of part.getRoot().listAnimations())
      for (const channel of map.get(anim).listChannels()) channel.setTargetNode(bones.get(channel.getTargetNode()?.getName()) ?? null);
    for (const scene of part.getRoot().listScenes()) map.get(scene).dispose();
    for (const node of part.getRoot().listNodes()) map.get(node).dispose();
  }
  keepAnimations(doc, asset.keepAnimations);
  // Seules les rotations voyagent d'un corps à l'autre : les translations des os imposeraient les proportions du mannequin.
  const moving = new Set(asset.translationBones ?? []);
  for (const anim of doc.getRoot().listAnimations())
    for (const channel of anim.listChannels()) {
      const path = channel.getTargetPath();
      if (path === "rotation" || (path === "translation" && moving.has(channel.getTargetNode()?.getName()))) continue;
      channel.getSampler()?.dispose();
      channel.dispose();
    }
  for (const skin of doc.getRoot().listSkins()) skin.dispose();
  for (const mesh of doc.getRoot().listMeshes()) mesh.dispose();
  await doc.transform(unpartition(), resample(), dedup(), prune({ keepLeaves: true }), meshopt({ encoder: MeshoptEncoder, level: "high" }));
  const file = join(out, `${asset.id}.glb`);
  await io.write(file, doc);
  return { files: [file] };
}

/** Sprites d'un pack (particules…) réunis en un atlas WebP à cases carrées, dans l'ordre de `files`. */
async function optimizeSprites(asset, src, out) {
  const tile = asset.tile ?? 128;
  const columns = asset.columns ?? 4;
  const rows = Math.ceil(asset.files.length / columns);
  const tiles = await Promise.all(
    asset.files.map(async (file, i) => ({
      input: await sharp(join(src, file)).resize(tile, tile, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer(),
      left: (i % columns) * tile,
      top: Math.floor(i / columns) * tile,
    })),
  );
  const file = join(out, `${asset.id}.webp`);
  await sharp({ create: { width: columns * tile, height: rows * tile, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(tiles)
    .webp({ quality: 85, alphaQuality: 90 })
    .toFile(file);
  return { files: [file] };
}

async function optimizeTexture(asset, src, out) {
  const files = [];
  for (const suffix of ["diff", "nor", "rough"]) {
    const file = join(out, `${asset.id}_${suffix}.webp`);
    await sharp(join(src, `${asset.id}_${suffix}.jpg`))
      .resize(TEXTURE_SIZE.texture, TEXTURE_SIZE.texture, { fit: "inside" })
      .webp({ quality: suffix === "diff" ? 82 : 90 })
      .toFile(file);
    files.push(file);
  }
  return { files };
}

async function optimizeHdri(asset, src, out) {
  const file = join(out, `${asset.id}.hdr`);
  await copyFile(join(src, `${asset.id}.hdr`), file);
  return { files: [file] };
}

const report = {};
for (const asset of await loadSources()) {
  const src = join(CACHE, asset.source, asset.id);
  const out = outputDir(asset);
  await mkdir(out, { recursive: true });
  const fn = { model: optimizeModel, texture: optimizeTexture, hdri: optimizeHdri, bundle: optimizeBundle, animations: optimizeAnimations, sprites: optimizeSprites }[asset.kind];
  const result = await fn(asset, src, out);
  const bytes = (await Promise.all(result.files.map((f) => stat(f)))).reduce((s, st) => s + st.size, 0);
  report[asset.id] = { ...result, bytes, files: result.files.map((f) => relative(ASSETS, f)) };
  const tri = result.triangles ? ` ${result.triangles.before}→${result.triangles.after} tris` : "";
  console.log(`✓ ${asset.id} ${(bytes / 1024).toFixed(0)} Ko${tri}`);
}
await writeFile(join(CACHE, "optimize-report.json"), JSON.stringify(report, null, 2));
