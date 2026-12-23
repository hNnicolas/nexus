import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import type { GameSlug } from "@nexus/shared-types";
import type { HubPortal } from "@/content/hub";

export interface HubSceneOptions {
  portals: readonly HubPortal[];
  reducedMotion: boolean;
  onHover: (slug: GameSlug | null) => void;
  onSelect: (slug: GameSlug) => void;
}

export interface HubSceneHandle {
  focus(slug: GameSlug | null): void;
  setPaused(paused: boolean): void;
  dispose(): void;
}

const RING_RADIUS = 15;
const CAMERA_DISTANCE = 34;
const CAMERA_HEIGHT = 13;
const DRIFT_SPEED = 0.05;
const DRAG_THRESHOLD = 6;
const CORE_RADIUS = 8;
const PLATFORM_RADIUS = 4.4;
const ISLAND_URL = "/assets/hub/props/kaykit_medieval_hexagon.glb";
const CHARACTER_URL = (id: string) => `/assets/hub/characters/kaykit_${id}.glb`;

type Cast = { id: string; clip: "Idle" | "Cheer" | "Spellcasting"; weapon?: string };
/** Deux habitants par portail, choisis pour l'univers du jeu ; l'ordre suit celui des portails. */
const PLATFORM_CAST: Record<string, readonly Cast[]> = {
  "mini-golf-world": [{ id: "rogue", clip: "Cheer" }, { id: "barbarian", clip: "Idle" }],
  "kart-universe": [{ id: "knight", clip: "Cheer", weapon: "1H_Sword" }, { id: "rogue_hooded", clip: "Idle" }],
  "kawaii-town": [{ id: "mage", clip: "Cheer" }, { id: "rogue", clip: "Idle" }],
  "lantern-duel": [{ id: "knight", clip: "Idle", weapon: "1H_Sword" }, { id: "barbarian", clip: "Cheer" }],
  "party-rush": [{ id: "barbarian", clip: "Cheer" }, { id: "mage", clip: "Idle", weapon: "2H_Staff" }],
  "dungeon-zero": [{ id: "skeleton_warrior", clip: "Idle" }, { id: "skeleton_mage", clip: "Spellcasting" }],
  neocity: [{ id: "mage", clip: "Spellcasting", weapon: "2H_Staff" }, { id: "knight", clip: "Idle", weapon: "1H_Sword" }],
};
const CENTER_CAST: readonly Cast[] = [{ id: "rogue_hooded", clip: "Cheer" }, { id: "knight", clip: "Idle", weapon: "1H_Sword" }];
/** Pièces d'équipement toujours visibles ; les armes ne le sont que si le rôle en prévoit une. */
const WEARABLE = /Helmet|Hat|Cape|Cloak|Hood|Eyes|Jaw/;

const BASIC_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const SWIRL_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uPower;
uniform vec3 uFrom;
uniform vec3 uTo;
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float a = atan(p.y, p.x);
  float s = sin(a * 3.0 + r * 9.0 - uTime * 1.6) * 0.5 + 0.5;
  vec3 color = mix(uFrom, uTo, s) * uPower * 1.4;
  gl_FragColor = vec4(color, smoothstep(1.0, 0.55, r) * 0.92);
}`;

/** Ciel de nuit : dégradé, nébuleuse en bruit, étoiles scintillantes. */
const SKY_FRAGMENT = /* glsl */ `
uniform float uTime;
varying vec3 vDir;
float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float n = mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), u.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), u.x), u.y),
                mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), u.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), u.x), u.y), u.z);
  return n;
}
void main() {
  vec3 d = normalize(vDir);
  float h = d.y * 0.5 + 0.5;
  vec3 col = mix(vec3(0.03, 0.04, 0.12), vec3(0.01, 0.015, 0.05), h);
  float n = noise(d * 2.5) * 0.6 + noise(d * 6.0) * 0.3 + noise(d * 13.0) * 0.1;
  float neb = smoothstep(0.45, 0.85, n) * smoothstep(-0.2, 0.5, d.y);
  col += mix(vec3(0.35, 0.12, 0.6), vec3(0.1, 0.35, 0.75), noise(d * 4.0 + 3.0)) * neb * 0.55;
  vec3 g = floor(d * 260.0);
  float star = step(0.9975, hash(g)) * (0.6 + 0.4 * sin(uTime * 2.0 + hash(g + 1.0) * 30.0));
  col += vec3(star) * smoothstep(-0.1, 0.2, d.y);
  col += vec3(0.25, 0.1, 0.45) * pow(1.0 - abs(d.y), 6.0) * 0.4;
  gl_FragColor = vec4(col, 1.0);
}`;

/** Hologramme : fresnel, lignes de balayage, grille ; à additionner. */
const HOLO_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform vec3 uColor;
uniform float uGrid;
varying vec3 vNormalW;
varying vec3 vViewW;
varying vec3 vPos;
void main() {
  float rim = pow(1.0 - abs(dot(normalize(vNormalW), normalize(vViewW))), 2.2);
  float scan = 0.5 + 0.5 * sin(vPos.y * 9.0 - uTime * 3.0);
  float lat = smoothstep(0.92, 1.0, abs(sin(vPos.y * uGrid)));
  float lon = smoothstep(0.94, 1.0, abs(sin(atan(vPos.z, vPos.x) * uGrid * 0.6)));
  float a = rim * 0.9 + (lat + lon) * 0.35 + scan * 0.05;
  gl_FragColor = vec4(uColor * (0.35 + rim * 1.3 + (lat + lon) * 0.5), a * 0.85);
}`;

const HOLO_VERTEX = /* glsl */ `
varying vec3 vNormalW;
varying vec3 vViewW;
varying vec3 vPos;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vNormalW = mat3(modelMatrix) * normal;
  vViewW = cameraPosition - w.xyz;
  vPos = position;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

/** Écran holographique : l'image du portail, lignes de balayage, bords lumineux, scintillement. */
const SCREEN_FRAGMENT = /* glsl */ `
uniform sampler2D uMap;
uniform float uTime;
uniform vec3 uColor;
uniform float uPower;
varying vec2 vUv;
void main() {
  vec4 tex = texture2D(uMap, vUv);
  vec2 e = min(vUv, 1.0 - vUv);
  float edge = 1.0 - smoothstep(0.0, 0.025, min(e.x, e.y * 1.8));
  float scan = 0.85 + 0.15 * sin(vUv.y * 220.0 - uTime * 6.0);
  float flicker = 0.94 + 0.06 * sin(uTime * 23.0 + vUv.y * 4.0);
  vec3 col = tex.rgb * scan * flicker * uPower * 0.85 + uColor * edge * 1.4;
  gl_FragColor = vec4(col, max(tex.a * 0.82, edge));
}`;

/** Passerelle : flux lumineux qui avance vers le portail. */
const FLOW_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform vec3 uFrom;
uniform vec3 uTo;
varying vec2 vUv;
void main() {
  float pulse = smoothstep(0.75, 1.0, fract(vUv.y * 3.0 - uTime * 0.8));
  vec3 col = mix(uFrom, uTo, vUv.y) * (0.9 + pulse * 1.4);
  gl_FragColor = vec4(col, 1.0);
}`;

interface PortalNode {
  slug: GameSlug;
  angle: number;
  group: THREE.Group;
  ring: THREE.Mesh<THREE.TorusGeometry, THREE.MeshStandardMaterial>;
  swirl: THREE.ShaderMaterial;
  screen: THREE.Mesh;
  screenMat: THREE.ShaderMaterial;
  baseEmissive: number;
  phase: number;
  highlight: number;
}

function shortestDelta(from: number, to: number) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

/** Rocher flottant : icosaèdre déformé selon la position (faces soudées), pointe vers le bas. */
function rockGeometry(seed: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const pos = g.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const k = 0.82 + 0.3 * (0.5 + 0.5 * Math.sin(x * 9.1 + y * 7.3 + z * 11.7 + seed));
    // Dessus plat, dessous en pointe : la silhouette d'une île flottante.
    const yy = y > 0 ? y * 0.15 : y * (1.6 + 0.6 * Math.sin(x * 3 + z * 2 + seed));
    pos.setXYZ(i, x * k, yy, z * k);
  }
  g.computeVertexNormals();
  return g;
}

/** Image de l'écran d'un portail, dessinée en canvas : titre, quartier, statut. */
function screenTexture(p: HubPortal): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 288;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 512, 288);
  grad.addColorStop(0, p.palette.from);
  grad.addColorStop(1, p.palette.to);
  g.globalAlpha = 0.55;
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 288);
  g.globalAlpha = 0.25;
  g.strokeStyle = "#ffffff";
  for (let x = 0; x < 512; x += 32) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, 288);
    g.stroke();
  }
  g.globalAlpha = 1;
  g.fillStyle = "#ffffff";
  g.font = "600 22px system-ui, sans-serif";
  g.fillText(p.district.toUpperCase(), 28, 52);
  g.font = "700 50px system-ui, sans-serif";
  g.fillText(p.title, 28, 128, 456);
  g.font = "400 22px system-ui, sans-serif";
  const words = p.blurb.split(" ");
  let line = "";
  let y = 176;
  for (const w of words) {
    if (g.measureText(line + w).width > 440) {
      g.fillText(line, 28, y);
      line = "";
      y += 30;
    }
    line += `${w} `;
  }
  g.fillText(line, 28, y);
  g.fillStyle = p.playable ? p.palette.accent : "#9aa3b2";
  g.font = "700 22px system-ui, sans-serif";
  g.fillText(p.playable ? "▶ JOUER" : "EN CONSTRUCTION", 28, 266);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Fenêtres éclairées d'une tour lointaine. */
function windowsTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#0b0f1e";
  g.fillRect(0, 0, 64, 128);
  const colors = ["#7fd8ff", "#ffcf7a", "#ff7ad9", "#9a8cff"];
  for (let y = 4; y < 128; y += 8)
    for (let x = 4; x < 64; x += 10)
      if (Math.random() < 0.45) {
        g.fillStyle = colors[Math.floor(Math.random() * colors.length)]!;
        g.fillRect(x, y, 5, 4);
      }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function createHubScene(container: HTMLElement, opts: HubSceneOptions): HubSceneHandle {
  const lowPower = matchMedia("(pointer: coarse)").matches || Math.min(screen.width, screen.height) < 700;
  const renderer = new THREE.WebGLRenderer({ antialias: window.devicePixelRatio < 2, powerPreference: lowPower ? "low-power" : "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, lowPower ? 1.5 : 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.domElement.style.display = "block";
  renderer.domElement.style.touchAction = "pan-y";
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog("#0a0d24", 70, 190);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 400);

  // Halo des néons sur les appareils puissants.
  let composer: EffectComposer | null = null;
  if (!lowPower) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.45, 0.95));
    composer.addPass(new OutputPass());
  }

  // Sans bloom (mobile), un peu plus de lumière ambiante pour garder la scène lisible.
  scene.add(new THREE.HemisphereLight("#7d8cff", "#1a1030", lowPower ? 2.2 : 1.4));
  const moon = new THREE.DirectionalLight("#c9d6ff", 1.8);
  moon.position.set(-20, 40, 25);
  scene.add(moon);

  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(d: T) => (disposables.push(d), d);
  const glow = (color: THREE.ColorRepresentation, k = 1.5) => keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), toneMapped: false }));
  const holo = (color: THREE.ColorRepresentation, grid: number) =>
    keep(
      new THREE.ShaderMaterial({
        vertexShader: HOLO_VERTEX,
        fragmentShader: HOLO_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(color) }, uGrid: { value: grid } },
      }),
    );
  const timed: THREE.ShaderMaterial[] = [];

  // Ciel.
  const skyMat = keep(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader: "varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: SKY_FRAGMENT,
    }),
  );
  const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(300, 32, 16)), skyMat);
  sky.renderOrder = -1;
  scene.add(sky);
  timed.push(skyMat);

  const planet = new THREE.Mesh(
    keep(new THREE.SphereGeometry(26, 32, 24)),
    keep(new THREE.MeshStandardMaterial({ color: "#5a6bbf", roughness: 0.9, emissive: "#1a2050", emissiveIntensity: 0.6, fog: false })),
  );
  planet.position.set(95, 70, -170);
  const planetRing = new THREE.Mesh(keep(new THREE.RingGeometry(34, 46, 64)), keep(new THREE.MeshBasicMaterial({ color: "#8a7cff", transparent: true, opacity: 0.25, side: THREE.DoubleSide, fog: false })));
  planetRing.position.copy(planet.position);
  planetRing.rotation.set(1.2, 0.3, 0.2);
  scene.add(planet, planetRing);

  // Plateforme centrale : étages en métal sombre, anneaux lumineux, rocher en dessous.
  const metal = keep(new THREE.MeshStandardMaterial({ color: "#161c33", metalness: 0.75, roughness: 0.35 }));
  const metalLight = keep(new THREE.MeshStandardMaterial({ color: "#252e52", metalness: 0.6, roughness: 0.4 }));
  const rockMat = keep(new THREE.MeshStandardMaterial({ color: "#2c2640", roughness: 0.95, flatShading: true }));
  const core = new THREE.Group();
  const tier = (r: number, h: number, y: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(keep(new THREE.CylinderGeometry(r, r * 0.97, h, 48)), mat);
    m.position.y = y - h / 2;
    core.add(m);
  };
  tier(CORE_RADIUS, 1.2, 0, metal);
  tier(CORE_RADIUS * 0.78, 0.5, 0.5, metalLight);
  tier(CORE_RADIUS * 0.45, 0.4, 0.9, metal);
  const ringLine = (r: number, y: number, color: THREE.ColorRepresentation, thick = 0.06) => {
    const m = new THREE.Mesh(keep(new THREE.TorusGeometry(r, thick, 6, 96)), glow(color));
    m.rotation.x = Math.PI / 2;
    m.position.y = y;
    return m;
  };
  core.add(ringLine(CORE_RADIUS + 0.02, 0.02, "#3fd8ff", 0.1), ringLine(CORE_RADIUS * 0.78, 0.52, "#3fd8ff"), ringLine(CORE_RADIUS * 0.6, 0.52, "#9a75ff"), ringLine(CORE_RADIUS * 0.45, 0.92, "#3fd8ff"));
  const coreRock = new THREE.Mesh(keep(rockGeometry(1)), rockMat);
  coreRock.scale.set(CORE_RADIUS * 0.95, 4, CORE_RADIUS * 0.95);
  coreRock.position.y = -1.3;
  core.add(coreRock);
  scene.add(core);

  // Globe holographique avec une île miniature et ses cristaux.
  const globe = new THREE.Group();
  globe.position.y = 4.8;
  const globeMat = holo("#4fc9ff", 6);
  timed.push(globeMat);
  globe.add(new THREE.Mesh(keep(new THREE.SphereGeometry(3.4, 40, 24)), globeMat));
  const mini = new THREE.Group();
  const miniRock = new THREE.Mesh(keep(rockGeometry(4)), rockMat);
  miniRock.scale.set(1.6, 1.1, 1.6);
  const crystalMat = glow("#bff4ff", 1.6);
  const crystalGeo = keep(new THREE.OctahedronGeometry(0.3, 0).scale(0.6, 2, 0.6));
  for (let i = 0; i < 9; i++) {
    const c = new THREE.Mesh(crystalGeo, crystalMat);
    const a = (i / 9) * Math.PI * 2;
    const r = i === 0 ? 0 : 0.5 + (i % 3) * 0.3;
    c.position.set(Math.cos(a) * r, 0.5 + (i === 0 ? 0.4 : 0), Math.sin(a) * r);
    c.scale.setScalar(i === 0 ? 1.6 : 0.7 + (i % 3) * 0.2);
    mini.add(c);
  }
  mini.add(miniRock);
  mini.position.y = -0.4;
  globe.add(mini);
  const pedestal = new THREE.Mesh(keep(new THREE.CylinderGeometry(1.2, 1.8, 1.2, 24)), metalLight);
  pedestal.position.y = 1.5;
  scene.add(globe, pedestal);

  // Faisceau du globe vers l'île au château, qui reste toujours derrière la cité.
  const beamMat = keep(
    new THREE.ShaderMaterial({
      vertexShader: BASIC_VERTEX,
      fragmentShader: "uniform float uTime; varying vec2 vUv; void main(){ float a = (1.0 - vUv.y) * 0.6 + 0.2; float p = 0.6 + 0.4 * sin(vUv.y * 40.0 - uTime * 6.0); gl_FragColor = vec4(vec3(0.35, 0.8, 1.0) * 2.0 * p, a * smoothstep(0.0, 0.08, vUv.y)); }",
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 } },
    }),
  );
  timed.push(beamMat);
  const beam = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.25, 0.45, 1, 12, 1, true).translate(0, 0.5, 0)), beamMat);
  scene.add(beam);

  const castleIsland = new THREE.Group();
  const castleRock = new THREE.Mesh(keep(rockGeometry(7)), rockMat);
  castleRock.scale.set(9, 7, 9);
  castleIsland.add(castleRock);
  const fallMat = keep(
    new THREE.ShaderMaterial({
      vertexShader: BASIC_VERTEX,
      fragmentShader: "uniform float uTime; varying vec2 vUv; void main(){ float s = fract(vUv.y * 4.0 + uTime * 1.2 + sin(vUv.x * 20.0) * 0.1); gl_FragColor = vec4(vec3(0.55, 0.85, 1.0) * (1.0 + s), (0.35 + s * 0.35) * smoothstep(0.0, 0.3, vUv.y)); }",
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 } },
    }),
  );
  timed.push(fallMat);
  const waterfall = new THREE.Mesh(keep(new THREE.PlaneGeometry(2.2, 26)), fallMat);
  waterfall.position.set(6.5, -13, 5);
  waterfall.rotation.y = 0.8;
  castleIsland.add(waterfall);
  scene.add(castleIsland);

  // Château KayKit (CC0) posé sur l'île dès qu'il est téléchargé ; l'île reste lisible sans.
  let islandRoot: THREE.Object3D | null = null;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader
    .loadAsync(ISLAND_URL)
    .then((gltf) => {
      if (disposed) return;
      islandRoot = gltf.scene;
      const piece = (name: string, x: number, z: number, rot = 0, s = 1) => {
        const src = gltf.scene.children.find((c) => c.name === name);
        if (!src) return;
        const o = src.clone(true);
        o.position.set(x, 0, z);
        o.rotation.y = rot;
        o.scale.setScalar(s);
        build.add(o);
      };
      const build = new THREE.Group();
      // Sept tuiles hexagonales : le centre et son anneau.
      const hex: [number, number][] = [[0, 0], [2, 0], [-2, 0], [1, 1.732], [-1, 1.732], [1, -1.732], [-1, -1.732]];
      for (const [x, z] of hex) piece("hex_grass", x, z);
      piece("building_castle_blue", 0, 0);
      piece("building_tower_A_blue", 2, 0, 0.4);
      piece("building_tower_B_blue", -2, 0, 1.2);
      piece("building_church_blue", 1, -1.732, 2.1);
      piece("mountain_B_grass_trees", -1, -1.732, 0.3);
      piece("trees_A_large", 1, 1.732, 0.8);
      piece("trees_B_large", -1, 1.732, 2.2);
      build.scale.setScalar(2.4);
      build.position.y = 0.9;
      castleIsland.add(build);
      render();
    })
    .catch(() => {
      // Repli : quelques flèches en géométrie simple au sommet de l'île.
      for (let i = 0; i < 4; i++) {
        const spire = new THREE.Mesh(keep(new THREE.ConeGeometry(0.9, 6 + i, 6)), metalLight);
        spire.position.set(Math.cos(i * 1.6) * 3, 3 + i * 0.5, Math.sin(i * 1.6) * 3);
        castleIsland.add(spire);
      }
    });

  // Portails : plateforme aux couleurs du jeu, passerelle, écran holographique, portail.
  const torusGeo = keep(new THREE.TorusGeometry(1.7, 0.16, 10, 40));
  const discGeo = keep(new THREE.CircleGeometry(1.58, 40));
  const hitGeo = keep(new THREE.SphereGeometry(3.4, 8, 6));
  const hitMat = keep(new THREE.MeshBasicMaterial({ visible: false }));
  const platformGeo = keep(new THREE.CylinderGeometry(PLATFORM_RADIUS, PLATFORM_RADIUS * 0.95, 0.9, 40));
  const platformRock = keep(rockGeometry(2));
  const screenGeo = keep(new THREE.PlaneGeometry(6.4, 3.6));
  const bridgeLength = RING_RADIUS - PLATFORM_RADIUS - CORE_RADIUS + 0.6;
  const bridgeGeo = keep(new THREE.BoxGeometry(1.8, 0.25, bridgeLength));
  const stripGeo = keep(new THREE.PlaneGeometry(0.16, bridgeLength).rotateX(-Math.PI / 2));

  const hitTargets: THREE.Object3D[] = [];
  const portals: PortalNode[] = opts.portals.map((p, i) => {
    const angle = (i / opts.portals.length) * Math.PI * 2;
    const x = Math.sin(angle) * RING_RADIUS;
    const z = Math.cos(angle) * RING_RADIUS;

    const group = new THREE.Group();
    group.position.set(x, 0, z);
    const base = new THREE.Mesh(platformGeo, metal);
    base.position.y = -0.45;
    const rock = new THREE.Mesh(platformRock, rockMat);
    rock.scale.set(PLATFORM_RADIUS * 0.95, 2, PLATFORM_RADIUS * 0.95);
    rock.position.y = -0.9;
    group.add(base, rock, ringLine(PLATFORM_RADIUS + 0.02, 0.02, p.palette.accent, 0.09), ringLine(PLATFORM_RADIUS * 0.7, 0.02, p.palette.accent, 0.04));

    const baseEmissive = p.playable ? 1.6 : 0.5;
    const ring = new THREE.Mesh(
      torusGeo,
      keep(new THREE.MeshStandardMaterial({ color: p.palette.accent, emissive: p.palette.accent, emissiveIntensity: baseEmissive, roughness: 0.4 })),
    );
    const swirl = keep(
      new THREE.ShaderMaterial({
        vertexShader: BASIC_VERTEX,
        fragmentShader: SWIRL_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uPower: { value: p.playable ? 1 : 0.4 },
          uFrom: { value: new THREE.Color(p.palette.from) },
          uTo: { value: new THREE.Color(p.palette.to) },
        },
      }),
    );
    const gate = new THREE.Group();
    gate.position.y = 2.1;
    gate.add(ring, new THREE.Mesh(discGeo, swirl));
    group.add(gate);
    gate.lookAt(x * 2, 2.1, z * 2);

    const screenMat = keep(
      new THREE.ShaderMaterial({
        vertexShader: BASIC_VERTEX,
        fragmentShader: SCREEN_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uMap: { value: keep(screenTexture(p)) },
          uTime: { value: 0 },
          uColor: { value: new THREE.Color(p.palette.accent) },
          uPower: { value: p.playable ? 1 : 0.6 },
        },
      }),
    );
    const screenMesh = new THREE.Mesh(screenGeo, screenMat);
    // L'écran flotte au fond de la plateforme, côté extérieur de la cité.
    screenMesh.position.set((x / RING_RADIUS) * 2.6, 5.2, (z / RING_RADIUS) * 2.6);
    group.add(screenMesh);

    const hit = new THREE.Mesh(hitGeo, hitMat);
    hit.position.y = 1.5;
    hit.userData.slug = p.slug;
    group.add(hit);
    hitTargets.push(hit);

    // Passerelle entre la plateforme centrale et le portail, liseré lumineux de chaque côté.
    const flow = keep(
      new THREE.ShaderMaterial({
        vertexShader: BASIC_VERTEX,
        fragmentShader: FLOW_FRAGMENT,
        side: THREE.DoubleSide,
        uniforms: { uTime: { value: 0 }, uFrom: { value: new THREE.Color("#3fd8ff") }, uTo: { value: new THREE.Color(p.palette.accent) } },
      }),
    );
    timed.push(flow);
    const bridge = new THREE.Group();
    const deck = new THREE.Mesh(bridgeGeo, metal);
    deck.position.y = -0.13;
    bridge.add(deck);
    for (const side of [-1, 1]) {
      const strip = new THREE.Mesh(stripGeo, flow);
      strip.position.set(side * 0.82, 0.01, 0);
      bridge.add(strip);
    }
    const mid = (CORE_RADIUS - 0.3 + bridgeLength / 2) / RING_RADIUS;
    bridge.position.set(x * mid, 0, z * mid);
    bridge.lookAt(x * 2, 0, z * 2);
    scene.add(group, bridge);

    return { slug: p.slug, angle, group, ring, swirl, screen: screenMesh, screenMat, baseEmissive, phase: i * 1.3, highlight: 0 };
  });

  // Cubes holographiques en orbite autour du globe.
  const cubeCount = lowPower ? 10 : 22;
  const cubeMat = holo("#7fd8ff", 0);
  timed.push(cubeMat);
  const cubes = new THREE.InstancedMesh(keep(new THREE.BoxGeometry(0.9, 0.9, 0.9)), cubeMat, cubeCount);
  const cubeOrbits = Array.from({ length: cubeCount }, (_, i) => ({ r: 6 + (i % 5) * 1.6, h: 3 + (i % 7) * 1.1, a: (i / cubeCount) * Math.PI * 2, s: 0.08 + (i % 3) * 0.03 }));
  scene.add(cubes);

  // En contrebas : forêt sombre et lanternes chaudes.
  const treeCount = lowPower ? 320 : 900;
  const trees = new THREE.InstancedMesh(keep(new THREE.ConeGeometry(1, 3.2, 6)), keep(new THREE.MeshStandardMaterial({ color: "#14322e", roughness: 1, flatShading: true })), treeCount);
  const tm = new THREE.Matrix4();
  const tq = new THREE.Quaternion();
  const tv = new THREE.Vector3();
  const ts = new THREE.Vector3();
  let seed = 11;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < treeCount; i++) {
    const a = rand() * Math.PI * 2;
    const r = 18 + Math.sqrt(rand()) * 120;
    const s = 1.4 + rand() * 1.8;
    trees.setMatrixAt(i, tm.compose(tv.set(Math.cos(a) * r, -34 + rand() * 2, Math.sin(a) * r), tq, ts.set(s, s * (0.8 + rand() * 0.6), s)));
  }
  scene.add(trees);
  const lanternGeo = keep(new THREE.BufferGeometry());
  const lanternPos = new Float32Array((lowPower ? 140 : 320) * 3);
  for (let i = 0; i < lanternPos.length; i += 3) {
    const a = rand() * Math.PI * 2;
    const r = 20 + Math.sqrt(rand()) * 115;
    lanternPos.set([Math.cos(a) * r, -31 + rand() * 3, Math.sin(a) * r], i);
  }
  lanternGeo.setAttribute("position", new THREE.BufferAttribute(lanternPos, 3));
  scene.add(new THREE.Points(lanternGeo, keep(new THREE.PointsMaterial({ color: new THREE.Color("#ffb45a").multiplyScalar(2), size: 0.9, toneMapped: false }))));

  // Skyline futuriste au loin, fenêtres éclairées.
  const towerTex = keep(windowsTexture());
  const towerCount = lowPower ? 18 : 36;
  const towers = new THREE.InstancedMesh(
    keep(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)),
    keep(new THREE.MeshStandardMaterial({ color: "#0b0f1e", emissive: "#ffffff", emissiveMap: towerTex, emissiveIntensity: 1.1, map: towerTex, roughness: 0.5 })),
    towerCount,
  );
  for (let i = 0; i < towerCount; i++) {
    const a = 2.5 + (i / towerCount) * 1.1 + (rand() - 0.5) * 0.05;
    const r = 115 + rand() * 30;
    const h = 12 + rand() * 26;
    const w = 3 + rand() * 4;
    towers.setMatrixAt(i, tm.compose(tv.set(Math.cos(a) * r, -30, Math.sin(a) * r), tq, ts.set(w, h, w)));
  }
  scene.add(towers);

  // Îlots flottants avec quelques arbres.
  const isletGeo = keep(rockGeometry(9));
  const pineGeo = keep(new THREE.ConeGeometry(0.7, 2.4, 6).translate(0, 1.2, 0));
  const pineMat = keep(new THREE.MeshStandardMaterial({ color: "#1f5a43", roughness: 1, flatShading: true }));
  const islets: THREE.Group[] = [];
  for (let i = 0; i < (lowPower ? 4 : 8); i++) {
    const g = new THREE.Group();
    const rock = new THREE.Mesh(isletGeo, rockMat);
    const s = 2.5 + rand() * 3;
    rock.scale.set(s, s * 0.9, s);
    g.add(rock);
    for (let k = 0; k < 3; k++) {
      const pine = new THREE.Mesh(pineGeo, pineMat);
      pine.position.set((rand() - 0.5) * s, 0.2, (rand() - 0.5) * s);
      g.add(pine);
    }
    // Hors du cercle parcouru par la caméra (rayon 34) : jamais d'îlot collé à l'objectif.
    const a = (i / 8) * Math.PI * 2 + 0.3;
    const r = 48 + rand() * 22;
    g.position.set(Math.cos(a) * r, -8 + rand() * 14, Math.sin(a) * r);
    g.userData.phase = rand() * 6;
    islets.push(g);
    scene.add(g);
  }

  // Vaisseaux en orbite haute : fuselage, ailes, réacteur lumineux.
  const shipBody = keep(new THREE.ConeGeometry(0.7, 4, 6).rotateX(Math.PI / 2));
  const shipWing = keep(new THREE.BoxGeometry(4.2, 0.12, 1.2));
  const shipMat = keep(new THREE.MeshStandardMaterial({ color: "#8f98b8", metalness: 0.8, roughness: 0.3 }));
  const engine = glow("#59c8ff", 3);
  const engineGeo = keep(new THREE.SphereGeometry(0.4, 8, 6));
  const ships = Array.from({ length: lowPower ? 2 : 4 }, (_, i) => {
    const g = new THREE.Group();
    const wing = new THREE.Mesh(shipWing, shipMat);
    wing.position.z = -0.6;
    const flame = new THREE.Mesh(engineGeo, engine);
    flame.position.z = -2.1;
    g.add(new THREE.Mesh(shipBody, shipMat), wing, flame);
    scene.add(g);
    return { g, r: 55 + i * 12, h: 22 + i * 6, speed: 0.08 + i * 0.03, phase: i * 1.7 };
  });

  // Habitants KayKit (CC0), animés ; sur mobile, un seul par portail et aucun au centre.
  const mixers: THREE.AnimationMixer[] = [];
  const cast: { at: THREE.Object3D; x: number; z: number; face: number; role: Cast }[] = [];
  portals.forEach((p) => {
    const roles = PLATFORM_CAST[p.slug] ?? [];
    roles.slice(0, lowPower ? 1 : 2).forEach((role, k) => {
      const side = k === 0 ? -1 : 1;
      // De part et d'autre du portail, un peu en avant, tournés vers l'extérieur de la cité.
      const tangent = p.angle + Math.PI / 2;
      cast.push({ at: p.group, x: Math.sin(tangent) * 2.6 * side + Math.sin(p.angle) * 0.8, z: Math.cos(tangent) * 2.6 * side + Math.cos(p.angle) * 0.8, face: p.angle, role });
    });
  });
  if (!lowPower) CENTER_CAST.forEach((role, k) => cast.push({ at: scene, x: (k ? 1 : -1) * 3.2, z: 3.2, face: 0.2 * (k ? 1 : -1), role }));
  const characterFiles = new Map<string, Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] } | null>>();
  const characters: THREE.Object3D[] = [];
  for (const c of cast) {
    let file = characterFiles.get(c.role.id);
    if (!file) {
      file = loader.loadAsync(CHARACTER_URL(c.role.id)).catch(() => null);
      characterFiles.set(c.role.id, file);
    }
    void file.then((gltf) => {
      if (!gltf || disposed) return;
      const figure = cloneSkinned(gltf.scene);
      figure.traverse((o) => {
        if (o instanceof THREE.Mesh && !(o instanceof THREE.SkinnedMesh)) o.visible = WEARABLE.test(o.name) || o.name === c.role.weapon;
      });
      figure.scale.setScalar(1.15);
      figure.position.set(c.x, c.at === scene ? 1.0 : 0, c.z);
      figure.rotation.y = c.face;
      c.at.add(figure);
      characters.push(figure);
      const clip = THREE.AnimationClip.findByName(gltf.animations, c.role.clip) ?? gltf.animations[0];
      if (clip) {
        const mixer = new THREE.AnimationMixer(figure);
        const action = mixer.clipAction(clip);
        action.time = Math.random() * clip.duration;
        action.play();
        mixer.update(0);
        mixers.push(mixer);
      }
      render();
    });
  }

  let yaw = 0.35;
  let targetYaw: number | null = null;
  let focused: GameSlug | null = null;
  let hovered: GameSlug | null = null;
  let paused = opts.reducedMotion;
  let visible = true;
  let time = 0;
  let last = performance.now();
  let frame = 0;
  let disposed = false;
  let dragging = false;
  let pointerDown = false;
  let downX = 0;
  let downYaw = 0;

  const up = new THREE.Vector3(0, 1, 0);
  const placeCamera = () => {
    camera.position.set(Math.sin(yaw) * CAMERA_DISTANCE, CAMERA_HEIGHT, Math.cos(yaw) * CAMERA_DISTANCE);
    camera.lookAt(0, 0.5, 0);
    // L'île au château reste à l'arrière-plan, face à la caméra ; le faisceau la relie au globe.
    castleIsland.position.set(-Math.sin(yaw) * 62, 17, -Math.cos(yaw) * 62);
    const from = new THREE.Vector3(0, 7.6, 0);
    const to = castleIsland.position.clone().add(new THREE.Vector3(0, -5, 0));
    const dir = to.clone().sub(from);
    beam.position.copy(from);
    beam.scale.set(1, dir.length(), 1);
    beam.quaternion.setFromUnitVectors(up, dir.normalize());
    for (const p of portals) p.screen.lookAt(camera.position.x, p.screen.getWorldPosition(tv).y, camera.position.z);
  };

  const applyHighlights = (instant: boolean, dt: number) => {
    for (const p of portals) {
      const goal = p.slug === focused || p.slug === hovered ? 1 : 0;
      p.highlight = instant ? goal : p.highlight + (goal - p.highlight) * Math.min(1, dt * 8);
      p.ring.material.emissiveIntensity = p.baseEmissive + p.highlight * 1.6;
      p.screenMat.uniforms.uPower!.value = (p.baseEmissive > 1 ? 1 : 0.6) + p.highlight * 0.5;
      p.group.scale.setScalar(1 + p.highlight * 0.1);
    }
  };

  const animate = (t: number) => {
    for (const m of timed) m.uniforms.uTime!.value = t;
    fallMat.uniforms.uTime!.value = t;
    for (const p of portals) {
      p.swirl.uniforms.uTime!.value = t;
      p.screenMat.uniforms.uTime!.value = t;
      p.group.position.y = Math.sin(t * 0.8 + p.phase) * 0.3;
    }
    mini.rotation.y = t * 0.3;
    globe.position.y = 4.8 + Math.sin(t * 1.1) * 0.15;
    cubeOrbits.forEach((o, i) => {
      const a = o.a + t * o.s;
      tq.setFromAxisAngle(up, t * 0.5 + i);
      cubes.setMatrixAt(i, tm.compose(tv.set(Math.cos(a) * o.r, o.h + Math.sin(t + i) * 0.4, Math.sin(a) * o.r), tq, ts.setScalar(0.6 + (i % 3) * 0.25)));
    });
    cubes.instanceMatrix.needsUpdate = true;
    for (const g of islets) g.position.y += Math.sin(t * 0.6 + (g.userData.phase as number)) * 0.004;
    for (const s of ships) {
      const a = s.phase + t * s.speed;
      s.g.position.set(Math.cos(a) * s.r, s.h + Math.sin(t * 0.5 + s.phase) * 2, Math.sin(a) * s.r);
      s.g.lookAt(Math.cos(a + 0.05) * s.r, s.g.position.y, Math.sin(a + 0.05) * s.r);
    }
  };

  const render = () => {
    if (composer) composer.render();
    else renderer.render(scene, camera);
  };

  const tick = (now: number) => {
    frame = 0;
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    time += dt;

    if (targetYaw !== null) {
      const delta = shortestDelta(yaw, targetYaw);
      yaw += delta * Math.min(1, dt * 3);
      if (Math.abs(delta) < 0.002) targetYaw = null;
    } else if (!dragging) {
      yaw += dt * DRIFT_SPEED;
    }
    animate(time);
    for (const m of mixers) m.update(dt);
    applyHighlights(false, dt);
    placeCamera();
    render();
    schedule();
  };

  const schedule = () => {
    if (!frame && !paused && visible && !disposed && !document.hidden) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  };

  /** Rendu ponctuel quand l'animation est en pause (mouvement réduit ou pause demandée). */
  const refresh = () => {
    if (paused) {
      if (targetYaw !== null) {
        yaw = targetYaw;
        targetYaw = null;
      }
      applyHighlights(true, 0);
      placeCamera();
      render();
    }
  };

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = container;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    composer?.setSize(w, h);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    camera.aspect = w / h;
    camera.fov = w < h ? 58 : 42;
    camera.updateProjectionMatrix();
    placeCamera();
    render();
  };

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const pick = (e: PointerEvent): GameSlug | null => {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(hitTargets, false)[0];
    return (hit?.object.userData.slug as GameSlug | undefined) ?? null;
  };

  const setHovered = (slug: GameSlug | null) => {
    if (slug === hovered) return;
    hovered = slug;
    renderer.domElement.style.cursor = slug ? "pointer" : "grab";
    opts.onHover(slug);
    refresh();
  };

  const onPointerDown = (e: PointerEvent) => {
    pointerDown = true;
    dragging = false;
    downX = e.clientX;
    downYaw = yaw;
  };
  const onPointerMove = (e: PointerEvent) => {
    if (pointerDown && Math.abs(e.clientX - downX) > DRAG_THRESHOLD) {
      dragging = true;
      targetYaw = null;
      yaw = downYaw - ((e.clientX - downX) / renderer.domElement.clientWidth) * Math.PI;
      renderer.domElement.style.cursor = "grabbing";
      refresh();
      return;
    }
    if (e.pointerType === "mouse") setHovered(pick(e));
  };
  const onPointerUp = (e: PointerEvent) => {
    if (pointerDown && !dragging) {
      const slug = pick(e);
      if (slug) opts.onSelect(slug);
    }
    pointerDown = false;
    dragging = false;
    if (e.pointerType === "mouse") renderer.domElement.style.cursor = hovered ? "pointer" : "grab";
  };
  const onPointerLeave = () => {
    pointerDown = false;
    dragging = false;
    setHovered(null);
  };
  const onVisibility = () => schedule();

  const canvas = renderer.domElement;
  canvas.style.cursor = "grab";
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointerleave", onPointerLeave);
  canvas.addEventListener("pointercancel", onPointerLeave);
  document.addEventListener("visibilitychange", onVisibility);

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting ?? true;
    schedule();
  });
  intersection.observe(container);

  animate(0);
  resize();
  applyHighlights(true, 0);
  schedule();

  return {
    focus(slug) {
      focused = slug;
      const node = portals.find((p) => p.slug === slug);
      if (node) targetYaw = node.angle;
      refresh();
    },
    setPaused(next) {
      paused = next;
      if (paused) {
        cancelAnimationFrame(frame);
        frame = 0;
        refresh();
      } else {
        schedule();
      }
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      intersection.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("pointercancel", onPointerLeave);
      for (const d of disposables) d.dispose();
      for (const mesh of [cubes, trees, towers]) mesh.dispose();
      islandRoot?.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          for (const m of [o.material].flat()) (m as THREE.Material).dispose();
        }
      });
      for (const m of mixers) m.stopAllAction();
      for (const c of characters) c.removeFromParent();
      void Promise.all(characterFiles.values()).then((files) =>
        files.forEach((gltf) =>
          gltf?.scene.traverse((o) => {
            if (o instanceof THREE.Mesh) {
              o.geometry.dispose();
              for (const m of [o.material].flat()) (m as THREE.Material).dispose();
            }
          }),
        ),
      );
      composer?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
