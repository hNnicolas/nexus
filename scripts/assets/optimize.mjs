// Optimise le cache brut vers assets/<jeu>/<catégorie>/ : GLB meshopt + textures WebP.
import { copyFile, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, mergeDocuments, meshopt, metalRough, prune, resample, simplify, textureCompress, unpartition, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";
import { DRIVEN, concat, parseBvh, retarget } from "./bvh.mjs";
import { toOgg } from "./audio.mjs";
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

// Arme fondue dans le maillage d'un personnage : triangles entièrement portés par un os nommé (« Sword »).
function dropJointTriangles(doc, names) {
  for (const node of doc.getRoot().listNodes()) {
    const skin = node.getSkin(), mesh = node.getMesh();
    if (!skin || !mesh) continue;
    const dropped = new Set(skin.listJoints().flatMap((j, i) => (names.some((n) => j.getName().includes(n)) ? [i] : [])));
    if (!dropped.size) continue;
    for (const prim of mesh.listPrimitives()) {
      const joints = prim.getAttribute("JOINTS_0"), weights = prim.getAttribute("WEIGHTS_0"), indices = prim.getIndices();
      if (!joints || !weights || !indices) continue;
      const held = (v) => {
        const j = joints.getElement(v, []), w = weights.getElement(v, []);
        return w.reduce((s, x, k) => s + (dropped.has(j[k]) ? x : 0), 0) > 0.5;
      };
      const keep = [];
      for (let i = 0; i < indices.getCount(); i += 3) {
        const tri = [0, 1, 2].map((k) => indices.getScalar(i + k));
        if (!tri.every(held)) keep.push(...tri);
      }
      indices.setArray(new Uint32Array(keep));
    }
  }
}

/** Produit de matrices 4×4 en colonnes, comme dans glTF. */
const mul = (a, b) => Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((sum, k) => sum + a[k * 4 + (i % 4)] * b[Math.floor(i / 4) * 4 + k], 0));

/** Inverse d'une matrice 4×4 (cofacteurs). */
function invert(m) {
  const inv = new Array(16);
  const [a, b, c, d, e, f, g, h, i, j, k, l, mm, n, o, p] = m;
  inv[0] = f * k * p - f * l * o - j * g * p + j * h * o + n * g * l - n * h * k;
  inv[4] = -e * k * p + e * l * o + i * g * p - i * h * o - mm * g * l + mm * h * k;
  inv[8] = e * j * p - e * l * n - i * f * p + i * h * n + mm * f * l - mm * h * j;
  inv[12] = -e * j * o + e * k * n + i * f * o - i * g * n - mm * f * k + mm * g * j;
  inv[1] = -b * k * p + b * l * o + j * c * p - j * d * o - n * c * l + n * d * k;
  inv[5] = a * k * p - a * l * o - i * c * p + i * d * o + mm * c * l - mm * d * k;
  inv[9] = -a * j * p + a * l * n + i * b * p - i * d * n - mm * b * l + mm * d * j;
  inv[13] = a * j * o - a * k * n - i * b * o + i * c * n + mm * b * k - mm * c * j;
  inv[2] = b * g * p - b * h * o - f * c * p + f * d * o + n * c * h - n * d * g;
  inv[6] = -a * g * p + a * h * o + e * c * p - e * d * o - mm * c * h + mm * d * g;
  inv[10] = a * f * p - a * h * n - e * b * p + e * d * n + mm * b * h - mm * d * f;
  inv[14] = -a * f * o + a * g * n + e * b * o - e * c * n - mm * b * g + mm * c * f;
  inv[3] = -b * g * l + b * h * k + f * c * l - f * d * k - j * c * h + j * d * g;
  inv[7] = a * g * l - a * h * k - e * c * l + e * d * k + i * c * h - i * d * g;
  inv[11] = -a * f * l + a * h * j + e * b * l - e * d * j - i * b * h + i * d * f;
  inv[15] = a * f * k - a * g * j - e * b * k + e * c * j + i * b * g - i * c * f;
  const det = a * inv[0] + b * inv[4] + c * inv[8] + d * inv[12];
  return inv.map((v) => v / det);
}

/** Maillage rigide rangé hors du squelette (haut d'une tenue…) : rattaché à un os, à la même place, pour suivre l'animation. */
function attachMeshes(doc, attach) {
  const nodes = doc.getRoot().listNodes();
  for (const [mesh, joint] of Object.entries(attach)) {
    const bone = nodes.find((n) => n.getName().startsWith(joint));
    if (!bone) throw new Error(`os introuvable : ${joint}`);
    for (const node of nodes.filter((n) => n.getMesh() && !n.getSkin() && n.getName().includes(mesh))) {
      reparent(node, bone);
    }
  }
}

/** Os d'accessoire (arme…) qui pend de la racine : rattaché à l'os qui le tient (main…), sans bouger au repos. */
function adoptJoints(doc, joints) {
  const nodes = doc.getRoot().listNodes();
  const find = (name) => nodes.find((n) => n.getName().startsWith(name)) ?? fail(`os introuvable : ${name}`);
  for (const [joint, parent] of Object.entries(joints)) reparent(find(joint), find(parent));
}

function fail(message) {
  throw new Error(message);
}

/** Rattache `node` à `parent` sans le déplacer. */
function reparent(node, parent) {
  const local = mul(invert(parent.getWorldMatrix()), node.getWorldMatrix());
  for (const p of node.listParents()) if ("removeChild" in p) p.removeChild(node);
  parent.addChild(node);
  node.setMatrix(local);
}

/**
 * Rig Rigify exporté sans ses contraintes : certains os déformants (DEF-) pendent d'os de mécanique immobiles.
 * Chacun est rattaché à l'os d'origine (ORG-) de même nom, que l'animation fait bouger.
 */
function adoptRigifyDef(doc) {
  const nodes = doc.getRoot().listNodes();
  const base = (n) => n.getName().replace(/_\d+$/, "");
  const org = new Map(nodes.filter((n) => base(n).startsWith("ORG-")).map((n) => [base(n).slice(4), n]));
  const parentOf = (n) => n.listParents().find((p) => p.propertyType === "Node");
  const orgAbove = (n) => {
    for (let p = parentOf(n); p; p = parentOf(p)) if (base(p).startsWith("ORG-")) return p;
    return null;
  };
  // Rattaché aussi quand l'ORG le plus proche n'est pas le bon : DEF-head sous ORG-neck ne suivrait pas la tête.
  for (const node of nodes) {
    const m = /^DEF-(.+?)(?:\.0\d)?(\.[LR])?$/.exec(base(node));
    const target = m && org.get(m[1] + (m[2] ?? ""));
    if (target && orgAbove(node) !== target) reparent(node, target);
  }
}

/** Matériaux sans éclairage dont la couleur est dans la texture émissive : la texture devient la couleur, éclairée par la scène. */
function emissiveToBase(doc) {
  for (const m of doc.getRoot().listMaterials()) {
    const tex = m.getEmissiveTexture();
    if (tex) {
      m.setBaseColorTexture(tex).setBaseColorFactor([1, 1, 1, 1]).setEmissiveTexture(null).setEmissiveFactor([0, 0, 0]);
    }
    m.setExtension("KHR_materials_unlit", null);
  }
}

/** Rigify exporté à plat (os DEF- pendus à la racine) : chacun retrouve son parent selon les conventions Rigify. */
const RIGIFY_FLAT = [
  [/^DEF-(eye|mouth|mono|mount|nose|cheek|hair|face|jaw|lip|tongue|teeth|brow|lid|ear|chin|forehead|temple)/, () => "DEF-spine.006"],
  [/^DEF-(pelvis|thigh\.[LR]$|skirt)/, () => "DEF-spine"],
  [/^DEF-(shoulder\.[LR]$|breast)/, () => "DEF-spine.003"],
  [/^DEF-upper_arm\.([LR])$/, (m) => `DEF-shoulder.${m[1]}`],
];

function adoptRigifyFlat(doc) {
  const base = (n) => n.getName().replace(/_\d+$/, "");
  const nodes = doc.getRoot().listNodes();
  const byName = new Map(nodes.map((n) => [base(n), n]));
  for (const skin of doc.getRoot().listSkins()) {
    const root = skin.listJoints().find((j) => !base(j).startsWith("DEF-"));
    for (const node of root?.listChildren() ?? []) {
      for (const [re, parent] of RIGIFY_FLAT) {
        const m = re.exec(base(node));
        const target = m && byName.get(parent(m));
        if (target && target !== node) {
          reparent(node, target);
          break;
        }
      }
    }
  }
}

/**
 * Os exportés tournés par rapport au maillage (tête penchée au repos) : chacun reprend, à pivot inchangé, l'orientation
 * de liaison relative à son parent, comme dans le maillage d'origine.
 */
function straightenJoints(doc, names) {
  const base = (n) => n.getName().replace(/_\d+$/, "");
  for (const skin of doc.getRoot().listSkins()) {
    const mesh = skin.listParents().find((p) => p.propertyType === "Node");
    if (!mesh) continue;
    const joints = skin.listJoints();
    const ibm = (n) => skin.getInverseBindMatrices().getElement(joints.indexOf(n), []);
    for (const name of names) {
      const joint = joints.find((j) => base(j) === name);
      const parent = joint?.listParents().find((p) => p.propertyType === "Node");
      if (!joint || !parent || !joints.includes(parent)) continue;
      const pivot = joint.getWorldMatrix().slice(12, 15);
      const skinning = mul(invert(mesh.getWorldMatrix()), mul(parent.getWorldMatrix(), ibm(parent)));
      const world = mul(mesh.getWorldMatrix(), mul(skinning, invert(ibm(joint))));
      world.splice(12, 3, ...pivot);
      joint.setMatrix(mul(invert(parent.getWorldMatrix()), world));
    }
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
  if (asset.attach) attachMeshes(doc, asset.attach);
  if (asset.rigifyDef) adoptRigifyDef(doc);
  if (asset.rigifyFlat) adoptRigifyFlat(doc);
  if (asset.emissiveBase) emissiveToBase(doc);
  if (asset.straighten) straightenJoints(doc, asset.straighten);
  if (asset.adoptJoints) adoptJoints(doc, asset.adoptJoints);
  if (asset.dropColors) dropColoredTriangles(doc, asset.dropColors);
  if (asset.dropJoints) dropJointTriangles(doc, asset.dropJoints);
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
const ARM_BONE = /clavicle|upperarm|lowerarm|hand|index|middle|pinky|ring|thumb/i;
const SPINE_BONE = /spine|neck|head/i;

function sampleChannel(sampler, t) {
  const times = sampler.getInput().getArray();
  const out = sampler.getOutput();
  const n = out.getElementSize();
  const at = (i) => out.getElement(i, new Array(n).fill(0));
  if (t <= times[0]) return at(0);
  const last = times.length - 1;
  if (t >= times[last]) return at(last);
  let i = 0;
  while (times[i + 1] < t) i++;
  const k = sampler.getInterpolation() === "STEP" ? 0 : (t - times[i]) / (times[i + 1] - times[i]);
  return blend(at(i), at(i + 1), k);
}

// Mélange linéaire ; les quaternions (4 composantes) sont pris par le plus court chemin puis renormalisés.
function blend(a, b, k) {
  if (a.length === 4 && a.reduce((s, v, i) => s + v * b[i], 0) < 0) b = b.map((v) => -v);
  const v = a.map((x, i) => x + (b[i] - x) * k);
  if (v.length !== 4) return v;
  const len = Math.hypot(...v) || 1;
  return v.map((x) => x / len);
}

const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const qinv = (a) => [-a[0], -a[1], -a[2], a[3]];
const CLAVICLE_PARENTS = ["root", "pelvis", "spine_01", "spine_02", "spine_03"];

/**
 * Compose un clip à partir de poses figées d'autres clips : à chaque clé, la pose `base`,
 * fondue vers la pose `over` avec un poids pour les bras (`arms`), le buste (`spine`, `body` par défaut) et le reste du corps (`body`).
 * Les poses sont désignées par [clip, fraction de sa durée]. Avec `arms` à 1, les clavicules sont recalculées
 * pour que les bras gardent leur orientation de la pose `over`, même si le buste est moins penché.
 */
function composeAnimation(doc, spec) {
  const anims = new Map(doc.getRoot().listAnimations().map((a) => [a.getName(), a]));
  const pose = ([name, at]) => {
    const anim = anims.get(name);
    if (!anim) throw new Error(`${spec.name} : clip ${name} introuvable`);
    const end = Math.max(...anim.listSamplers().map((sp) => sp.getInput().getMax([])[0]));
    const map = new Map();
    for (const ch of anim.listChannels()) map.set(`${ch.getTargetNode().getName()}|${ch.getTargetPath()}`, { node: ch.getTargetNode(), path: ch.getTargetPath(), value: sampleChannel(ch.getSampler(), at * end) });
    return map;
  };
  const keys = spec.keys.map((k) => ({ t: k.t, base: pose(k.base), over: k.over ? pose(k.over) : null, arms: k.arms ?? 0, spine: k.spine ?? k.body ?? 0, body: k.body ?? 0 }));
  const buffer = doc.getRoot().listBuffers()[0];
  const input = doc.createAccessor().setType("SCALAR").setArray(new Float32Array(keys.map((k) => k.t))).setBuffer(buffer);
  const anim = doc.createAnimation(spec.name);
  const nodes = new Map(doc.getRoot().listNodes().map((n) => [n.getName(), n]));
  const poses = keys.map((k) => {
    const out = new Map();
    for (const [id, { node, value }] of k.base) {
      const o = k.over?.get(id);
      const w = ARM_BONE.test(node.getName()) ? k.arms : SPINE_BONE.test(node.getName()) ? k.spine : k.body;
      out.set(id, o && w > 0 ? blend(value, o.value, w) : value);
    }
    if (k.over && k.arms >= 1) {
      const world = (get) => CLAVICLE_PARENTS.reduce((q, name) => qmul(q, get(`${name}|rotation`) ?? nodes.get(name).getRotation()), [0, 0, 0, 1]);
      const fix = qmul(qinv(world((id) => out.get(id))), world((id) => k.over.get(id)?.value));
      for (const side of ["l", "r"]) {
        const id = `clavicle_${side}|rotation`;
        if (k.over.has(id)) out.set(id, qmul(fix, k.over.get(id).value));
      }
    }
    return out;
  });
  for (const [id, { node, path }] of keys[0].base) {
    const values = poses.flatMap((p) => p.get(id));
    const output = doc.createAccessor().setType(path === "rotation" ? "VEC4" : "VEC3").setArray(new Float32Array(values)).setBuffer(buffer);
    const sampler = doc.createAnimationSampler().setInput(input).setOutput(output).setInterpolation("LINEAR");
    anim.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(sampler));
  }
}

const FINGER = /^(index|middle|pinky|ring|thumb)_0[1-3]_/;

/**
 * Clips de mocap BVH (cache d'un autre asset) transposés sur le squelette de la bibliothèque ; les doigts prennent, figée,
 * la pose `hands` ([clip, fraction]) : un poing fermé.
 */
async function addMocap(doc, spec, sources) {
  const from = sources.find((a) => a.id === spec.from);
  if (!from) throw new Error(`mocap : asset ${spec.from} introuvable`);
  const nodes = [];
  const walk = (n, parent) => {
    nodes.push({ name: n.getName(), parent, translation: n.getTranslation(), rotation: n.getRotation(), node: n });
    for (const c of n.listChildren()) walk(c, n.getName());
  };
  for (const scene of doc.getRoot().listScenes()) for (const n of scene.listChildren()) walk(n, null);
  const anims = new Map(doc.getRoot().listAnimations().map((a) => [a.getName(), a]));
  const hands = new Map();
  if (spec.hands) {
    const anim = anims.get(spec.hands[0]);
    const end = Math.max(...anim.listSamplers().map((sp) => sp.getInput().getMax([])[0]));
    for (const ch of anim.listChannels())
      if (ch.getTargetPath() === "rotation" && FINGER.test(ch.getTargetNode().getName())) hands.set(ch.getTargetNode().getName(), sampleChannel(ch.getSampler(), spec.hands[1] * end));
  }
  const buffer = doc.getRoot().listBuffers()[0];
  const cache = new Map();
  const take = async (part) => {
    const path = join(CACHE, from.source, from.id, "files", part.file);
    if (!cache.has(path)) cache.set(path, parseBvh(await readFile(path, "utf8")));
    return retarget(cache.get(path), nodes, { step: spec.step, ...part });
  };
  for (const clip of spec.clips) {
    // `parts` : un enchaînement de plusieurs prises (combinaison de poings).
    const res = clip.parts ? concat(await Promise.all(clip.parts.map(take))) : await take(clip);
    const input = doc.createAccessor().setType("SCALAR").setArray(new Float32Array(res.times)).setBuffer(buffer);
    const still = doc.createAccessor().setType("SCALAR").setArray(new Float32Array([0])).setBuffer(buffer);
    const anim = doc.createAnimation(clip.name);
    const add = (node, path, values, type, times = input) => {
      const output = doc.createAccessor().setType(type).setArray(new Float32Array(values)).setBuffer(buffer);
      const sampler = doc.createAnimationSampler().setInput(times).setOutput(output).setInterpolation("LINEAR");
      anim.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(sampler));
    };
    for (const n of nodes) {
      if (DRIVEN.has(n.name)) add(n.node, "rotation", res.local[n.name].flat(), "VEC4");
      else if (hands.has(n.name)) add(n.node, "rotation", hands.get(n.name), "VEC4", still);
    }
    add(nodes.find((n) => n.name === "pelvis").node, "translation", res.pelvis.flat(), "VEC3");
    console.log(`  ${clip.name} ← ${clip.file ?? clip.parts.map((p) => p.file).join(" + ")} (${res.times.length} images${res.effector ? `, impact ${res.effector}` : ""})`);
  }
}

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
  for (const spec of asset.compose ?? []) composeAnimation(doc, spec);
  // Avant l'élagage : la pose des doigts peut venir d'un clip qui n'est pas gardé.
  if (asset.mocap) await addMocap(doc, asset.mocap, await loadSources());
  keepAnimations(doc, [...asset.keepAnimations, ...(asset.mocap?.clips.map((c) => c.name) ?? [])]);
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

/** Sons aplatis en « <id>_<chemin>.ogg » : OGG d'origine copiés tels quels, WAV et FLAC nettoyés et encodés. */
async function optimizeSounds(asset, src, out) {
  const files = [];
  for (const file of asset.files) {
    const name = file.replace(/\.(ogg|wav|flac)$/i, "").toLowerCase().replace(/[^a-z0-9_.-]+/g, "_");
    const dest = join(out, `${asset.id}_${name}.ogg`);
    if (/\.ogg$/i.test(file)) await copyFile(join(src, file), dest);
    else await toOgg(join(src, file), dest);
    files.push(dest);
  }
  return { files };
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
// ONLY=id1,id2 : n'optimise que ces assets.
const only = process.env.ONLY?.split(",");
for (const asset of await loadSources()) {
  // Une mocap n'a pas de fichier propre : ses clips rejoignent la bibliothèque d'animations qui la cite.
  if ((only && !only.includes(asset.id)) || asset.kind === "mocap") continue;
  const src = join(CACHE, asset.source, asset.id);
  const out = outputDir(asset);
  await mkdir(out, { recursive: true });
  const fn = { model: optimizeModel, texture: optimizeTexture, hdri: optimizeHdri, bundle: optimizeBundle, animations: optimizeAnimations, sprites: optimizeSprites, sounds: optimizeSounds }[asset.kind];
  const result = await fn(asset, src, out);
  const bytes = (await Promise.all(result.files.map((f) => stat(f)))).reduce((s, st) => s + st.size, 0);
  report[asset.id] = { ...result, bytes, files: result.files.map((f) => relative(ASSETS, f)) };
  const tri = result.triangles ? ` ${result.triangles.before}→${result.triangles.after} tris` : "";
  console.log(`✓ ${asset.id} ${(bytes / 1024).toFixed(0)} Ko${tri}`);
}
await writeFile(join(CACHE, "optimize-report.json"), JSON.stringify(report, null, 2));
