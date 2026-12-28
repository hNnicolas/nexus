// Portraits de l'écran de sélection de Lantern Duel : chaque combattant rendu dans sa pose de garde, fond transparent.
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import sharp from "sharp";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const root = join(web, "../..");
const game = join(root, "games/lantern-duel/src");
const ts = createRequire(join(root, "package.json"))("typescript");
const three = join(web, "node_modules/three");
const out = join(web, "public/images/games/lantern-duel");
const [W, H] = [240, 320];
const ART = [400, 520];

const transpile = async (file) =>
  ts.transpileModule(await readFile(join(game, file), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const modules = {
  "/rig.js": await transpile("rig.ts"),
  "/props.js": (await transpile("props.ts")).replace('from "./rig"', 'from "/rig.js"'),
  "/fighters.js": await transpile("fighters.ts"),
};

const page = /* html */ `<!doctype html><html><body style="margin:0;background:transparent">
<canvas id="c"></canvas>
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { applyGaze, createGaze, mixamoName, retargetToMixamo } from "/rig.js";
import { FIGHTERS } from "/fighters.js";
import { attachProps, settleProps } from "/props.js";
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById("c"), antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.3;
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const moves = await loader.loadAsync("/assets/characters/duel_moves.glb");
// Un combattant dans la pose clip à t (part de la durée), vu par la caméra donnée.
window.render = async ({ id, clip: clipName, t, yaw, cam, look, fov, w, h, gaze: gazeWeight, art }) => {
  const def = FIGHTERS[id];
  const body = await loader.loadAsync(\`/assets/characters/\${def.look.model}.glb\`);
  const model = clone(body.scene);
  model.traverse((o) => o.isMesh && (o.frustumCulled = false));
  const clips = retargetToMixamo(moves.animations, clone(moves.scene), model);
  const box = new THREE.Box3().setFromObject(model);
  const k = def.look.height / (box.max.y - box.min.y);
  model.scale.setScalar(k);
  model.position.set(-(box.min.x + box.max.x) * k / 2, -box.min.y * k, -(box.min.z + box.max.z) * k / 2);
  let hanging = [];
  if (def.props) {
    const scenes = new Map();
    for (const p of def.props) scenes.set(p.model, (await loader.loadAsync(\`/assets/props/\${p.model}.glb\`)).scene);
    hanging = attachProps(model, def.props, scenes, false);
  }
  const holder = new THREE.Group().add(model);
  holder.rotation.y = yaw;
  const scene = new THREE.Scene().add(holder);
  scene.add(new THREE.HemisphereLight(0xfff4e6, 0x2a2440, 2.2));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(2, 3, 4);
  const rim = new THREE.DirectionalLight(def.color, 3);
  rim.position.set(-3, 2, -2);
  const rim2 = new THREE.DirectionalLight(def.color, 2);
  rim2.position.set(3, 1, -2);
  scene.add(key, rim, rim2);
  const gaze = createGaze(holder);
  const mixer = new THREE.AnimationMixer(model);
  const clip = clips.find((c) => c.name === (clipName ?? def.idle));
  if (clip) mixer.clipAction(clip).play();
  mixer.update(clip ? clip.duration * t : 0);
  if (art) {
    // Pose d'attaque : recentrée, et éclairée de face pour les tenues sombres.
    holder.updateMatrixWorld(true);
    // Cadré sur le corps (bassin et tête), pas sur une arme qui dépasse.
    const bone = (n) => { let b; model.traverse((o) => !b && o.isBone && mixamoName(o.name) === n && (b = o)); return b.getWorldPosition(new THREE.Vector3()); };
    const hips = bone("Hips");
    const top = bone("Head").y + 0.35;
    holder.position.x -= hips.x;
    holder.position.z -= hips.z;
    // Tête dans le tiers haut, même accroupi ; caméra un peu plus basse que le regard.
    look = [0, top - 0.55, 0];
    cam = [cam[0], top - 0.85, cam[2]];
    const fill = new THREE.DirectionalLight(0xffffff, 1.4);
    fill.position.set(cam[0], cam[1] + 0.5, cam[2]);
    scene.add(fill);
  }
  const camera = new THREE.PerspectiveCamera(fov, w / h, 0.1, 50);
  camera.position.set(...cam);
  holder.updateMatrixWorld(true);
  applyGaze(gaze, camera.position.clone(), gazeWeight);
  settleProps(hanging);
  holder.updateMatrixWorld(true);
  camera.lookAt(...look);
  renderer.setSize(w * 2, h * 2, false);
  renderer.render(scene, camera);
};
document.title = "ready";
</script></body></html>`;

const types = { ".js": "text/javascript", ".glb": "model/gltf-binary", ".bin": "application/octet-stream" };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  try {
    if (path === "/") return res.end(page);
    if (modules[path]) return res.writeHead(200, { "content-type": types[".js"] }).end(modules[path]);
    const [base, rest] = path.startsWith("/three/") ? [three, path.slice(7)] : path.startsWith("/assets/") ? [join(root, "assets/lantern-duel"), path.slice(8)] : [];
    if (!base) throw new Error();
    const file = join(base, normalize(rest).replace(/^(\.\.[/\\])+/, ""));
    res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" }).end(await readFile(file));
  } catch {
    res.writeHead(404).end();
  }
}).listen(0);
const port = server.address().port;

const { FIGHTERS, FIGHTER_IDS } = await import(`data:text/javascript,${encodeURIComponent(modules["/fighters.js"])}`);
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
const tab = await browser.newPage({ viewport: { width: 1200, height: 1400 } });
tab.on("pageerror", (e) => console.error(e.message));
await tab.goto(`http://localhost:${port}/`);
await tab.waitForFunction(() => document.title === "ready", null, { timeout: 60_000 });
const shot = async (spec, file) => {
  await tab.evaluate((s) => window.render(s), spec);
  const png = await tab.locator("canvas").screenshot({ omitBackground: true });
  await sharp(png).resize(spec.w, spec.h).webp({ quality: 80, alphaQuality: 90 }).toFile(join(out, file));
};
const only = process.argv[2];
for (const id of FIGHTER_IDS) {
  if (only && only !== id) continue;
  // Cadrage commun : les tailles restent comparables d'un portrait à l'autre.
  await shot({ id, t: 0.25, yaw: 0.45, cam: [0, 1.1, 5.1], look: [0, 0.95, 0], fov: 24, w: W, h: H, gaze: 1 }, `${id}.webp`);
  // Illustration : pose signature en contre-plongée, tête dans le tiers haut.
  const { clip, t } = FIGHTERS[id].art;
  await shot({ id, clip, t, yaw: 0.5, cam: [0.5, 0, 2.9], look: [0, 0, 0], fov: 30, w: ART[0], h: ART[1], gaze: 0.6, art: true }, `${id}-art.webp`);
  console.log(`portraits : ${id}`);
}
await browser.close();
server.close();
