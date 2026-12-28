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

const transpile = async (file) =>
  ts.transpileModule(await readFile(join(game, file), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const modules = { "/rig.js": await transpile("rig.ts"), "/fighters.js": await transpile("fighters.ts") };

const page = /* html */ `<!doctype html><html><body style="margin:0;background:transparent">
<canvas id="c" width="${W * 2}" height="${H * 2}"></canvas>
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { applyGaze, createGaze, retargetToMixamo } from "/rig.js";
import { FIGHTERS } from "/fighters.js";
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById("c"), antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.3;
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const moves = await loader.loadAsync("/assets/characters/duel_moves.glb");
window.portrait = async (id) => {
  const def = FIGHTERS[id];
  const body = await loader.loadAsync(\`/assets/characters/\${def.look.model}.glb\`);
  const model = clone(body.scene);
  model.traverse((o) => o.isMesh && (o.frustumCulled = false));
  const clips = retargetToMixamo(moves.animations, clone(moves.scene), model);
  const box = new THREE.Box3().setFromObject(model);
  const k = def.look.height / (box.max.y - box.min.y);
  model.scale.setScalar(k);
  model.position.set(-(box.min.x + box.max.x) * k / 2, -box.min.y * k, -(box.min.z + box.max.z) * k / 2);
  const holder = new THREE.Group().add(model);
  holder.rotation.y = 0.45;
  const scene = new THREE.Scene().add(holder);
  scene.add(new THREE.HemisphereLight(0xfff4e6, 0x2a2440, 2.2));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(2, 3, 4);
  const rim = new THREE.DirectionalLight(def.color, 3);
  rim.position.set(-3, 2, -2);
  scene.add(key, rim);
  const gaze = createGaze(holder);
  const mixer = new THREE.AnimationMixer(model);
  const clip = clips.find((c) => c.name === def.idle);
  if (clip) mixer.clipAction(clip).play();
  mixer.update(clip ? clip.duration * 0.25 : 0);
  // Cadrage commun : les tailles restent comparables d'un portrait à l'autre.
  const camera = new THREE.PerspectiveCamera(24, ${W} / ${H}, 0.1, 50);
  camera.position.set(0, 1.1, 5.1);
  holder.updateMatrixWorld(true);
  applyGaze(gaze, camera.position.clone(), 1);
  holder.updateMatrixWorld(true);
  camera.lookAt(0, 0.95, 0);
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

const { FIGHTER_IDS } = await import(`data:text/javascript,${encodeURIComponent(modules["/fighters.js"])}`);
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
const tab = await browser.newPage({ viewport: { width: W * 2, height: H * 2 } });
tab.on("pageerror", (e) => console.error(e.message));
await tab.goto(`http://localhost:${port}/`);
await tab.waitForFunction(() => document.title === "ready", null, { timeout: 60_000 });
for (const id of FIGHTER_IDS) {
  await tab.evaluate((id) => window.portrait(id), id);
  const png = await tab.locator("canvas").screenshot({ omitBackground: true });
  await sharp(png).resize(W, H).webp({ quality: 80, alphaQuality: 90 }).toFile(join(out, `${id}.webp`));
  console.log(`portrait : ${id}`);
}
await browser.close();
server.close();
