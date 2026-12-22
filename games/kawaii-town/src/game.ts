import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import type { NexusGameSDK } from "@nexus/game-sdk";
import { AREA, buildCity, type City, type CityModels } from "./scene/city";
import { createFireworks } from "./scene/fireworks";
import { createMinimap, type MinimapMarker } from "./scene/minimap";
import { buildWalkGrid } from "./scene/walkgrid";
import {
  CARRY_MAX,
  GAME_SECONDS,
  GOALS,
  IDLE,
  SIM_HZ,
  STALL_NAMES,
  STAMP_NAMES,
  TREATS,
  TREAT_NAMES,
  clockAt,
  createTown,
  walkable,
  type Input,
  type Order,
  type StallId,
  type StampId,
  type Town,
  type Treat,
  type WalkGrid,
} from "./sim";

const STEP = 1 / SIM_HZ;
export const CHARACTER_COUNT = 12;

export type KawaiiPhase = "loading" | "ready" | "playing" | "finished";

export interface KawaiiStall {
  id: StallId;
  name: string;
  order: Order | null;
  secondsLeft: number;
  /** Part de patience restante, de 0 à 1. */
  patience: number;
  distance: number;
  direction: string;
}

export interface KawaiiState {
  phase: KawaiiPhase;
  /** Avancement du chargement, de 0 à 1. */
  loaded: number;
  clock: string;
  secondsLeft: number;
  yen: number;
  goals: readonly number[];
  stars: number;
  delivered: number;
  missed: number;
  combo: number;
  multiplier: number;
  rush: boolean;
  boostSeconds: number;
  vendingReadyIn: number;
  carried: Record<Treat, number>;
  carryMax: number;
  stalls: KawaiiStall[];
  stamps: { id: StampId; name: string; taken: boolean }[];
  /** Prochaine destination conseillée, aussi montrée par la flèche au sol. */
  target: { label: string; distance: number; direction: string } | null;
  mapView: boolean;
  announcement: { id: number; title: string; message: string } | null;
}

export interface KawaiiResult {
  yen: number;
  stars: number;
  delivered: number;
  missed: number;
  stamps: StampId[];
}

export interface KawaiiMountOptions {
  sdk: NexusGameSDK;
  assetBase: string;
  reducedMotion: boolean;
  minimap?: HTMLCanvasElement | null;
  onState(state: KawaiiState): void;
  onError(error: "webgl" | "assets"): void;
  onResult(result: KawaiiResult): void;
}

export interface KawaiiHandle {
  /** Lance la journée avec le personnage choisi (index dans le pack, 0 à CHARACTER_COUNT − 1). */
  start(character: number): void;
  restart(): void;
  setPaused(paused: boolean): void;
  setMuted(muted: boolean): void;
  setMapView(on: boolean): void;
  /** Joystick tactile : direction écran (x vers la droite, y vers le haut), longueur ≤ 1. */
  setTouch(stick: { x: number; y: number }, run: boolean): void;
  dispose(): void;
}

export const TREAT_GLYPHS: Record<Treat, string> = { strawberry: "🍓", avocado: "🥑", ramen: "🍜", takoyaki: "🐙" };
const STALL_COLORS: Record<StallId, string> = { truck: "#ffd166", yatai: "#ff8fab", kakigori: "#7fd8ff", kawazuya: "#c3a6ff", inakaya: "#9be564" };
const STALL_LETTERS: Record<StallId, string> = { truck: "F", yatai: "Y", kakigori: "K", kawazuya: "R", inakaya: "S" };
const DIRECTIONS = ["au nord", "au nord-est", "à l'est", "au sud-est", "au sud", "au sud-ouest", "à l'ouest", "au nord-ouest"];

/** Direction cardinale de a vers b ; l'est est vers −x. */
function direction(from: { x: number; z: number }, to: { x: number; z: number }): string {
  const a = Math.atan2(-(to.x - from.x), to.z - from.z);
  return DIRECTIONS[(Math.round(a / (Math.PI / 4)) + 8) % 8]!;
}

function hasWebGL2(): boolean {
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
}

const SKY_FRAG = /* glsl */ `
varying vec3 vDir;
uniform float uTime;
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform float uNight;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uTop, pow(h, 0.55));
  vec2 uv = d.xz / (d.y + 0.3) * 1.4 + vec2(uTime * 0.008, 0.0);
  float c = noise(uv) * 0.6 + noise(uv * 2.3) * 0.4;
  col = mix(col, mix(vec3(1.0, 0.97, 0.99), uHorizon * 1.1, uNight), smoothstep(0.55, 0.78, c) * smoothstep(0.03, 0.3, d.y) * 0.8);
  float stars = step(0.997, hash(floor(d.xz / (d.y + 0.2) * 220.0))) * uNight * smoothstep(0.15, 0.5, d.y);
  gl_FragColor = vec4(col + stars, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Couleurs du ciel et de la lumière au fil de la journée : matin, midi, heure dorée, crépuscule. */
const DAY_KEYS = [
  { p: 0, top: "#8fc8ff", horizon: "#ffe1ea", sun: "#fff1dc", sunI: 2.4, hemi: 1.5, night: 0 },
  { p: 0.45, top: "#6fb7ff", horizon: "#fff0f4", sun: "#fff6e8", sunI: 2.8, hemi: 1.6, night: 0 },
  { p: 0.78, top: "#7a9cf0", horizon: "#ffc28f", sun: "#ffb46b", sunI: 2.1, hemi: 1.2, night: 0.1 },
  { p: 1, top: "#25275e", horizon: "#ff8a7a", sun: "#ff8a5c", sunI: 0.7, hemi: 0.6, night: 1 },
];

/** Sons de carillon synthétisés : rien à télécharger. */
function createAudio() {
  let ctx: AudioContext | null = null;
  let muted = false;
  const tone = (freq: number, at: number, dur: number, gain = 0.08, type: OscillatorType = "triangle") => {
    if (muted) return;
    ctx ??= new AudioContext();
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + dur);
  };
  return {
    set muted(m: boolean) {
      muted = m;
    },
    pickup: () => [880, 1320].forEach((f, i) => tone(f, i * 0.07, 0.18)),
    full: () => tone(220, 0, 0.25, 0.06),
    deliver: () => [660, 880, 1100, 1320].forEach((f, i) => tone(f, i * 0.09, 0.3)),
    stamp: () => [523, 784, 1047, 1568].forEach((f, i) => tone(f, i * 0.08, 0.4, 0.07, "sine")),
    star: () => [784, 988, 1175, 1568, 1976].forEach((f, i) => tone(f, i * 0.1, 0.6, 0.07, "sine")),
    boom: () => tone(70 + Math.random() * 40, 0, 0.6, 0.12, "sawtooth"),
    end: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.16, 0.5)),
    dispose: () => void ctx?.close(),
  };
}

type Actor = { root: THREE.Object3D; mixer: THREE.AnimationMixer; actions: Record<string, THREE.AnimationAction>; current: string };

export function mountKawaii(container: HTMLElement, opts: KawaiiMountOptions): KawaiiHandle | null {
  if (!hasWebGL2()) {
    opts.onError("webgl");
    return null;
  }
  const lowPower = matchMedia("(pointer: coarse)").matches || Math.min(screen.width, screen.height) < 700;
  const renderer = new THREE.WebGLRenderer({ antialias: !lowPower, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, lowPower ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = !lowPower;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.style.display = "block";
  renderer.domElement.style.touchAction = "none";
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const fog = new THREE.Fog("#ffe6ef", 90, 230);
  scene.fog = fog;
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 600);
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(d: T) => (disposables.push(d), d);
  const audio = createAudio();

  const skyMat = keep(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { uTime: { value: 0 }, uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uNight: { value: 0 } },
      vertexShader: "varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: SKY_FRAG,
    }),
  );
  const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(400, 32, 16)), skyMat);
  sky.renderOrder = -1;
  sky.userData.noWalkProbe = true;
  scene.add(sky);
  const hemi = new THREE.HemisphereLight("#fff0f6", "#a6d98c", 1.5);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight("#fff4e0", 2.6);
  sun.castShadow = !lowPower;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 160 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);

  const world = new THREE.Group();
  scene.add(world);
  const dynamic = new THREE.Group();
  dynamic.userData.noWalkProbe = true;
  scene.add(dynamic);

  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let loadedCount = 0;
  let totalCount = 1;
  const load = (path: string) =>
    loader
      .loadAsync(`${opts.assetBase}/${path}`)
      .catch(() => null)
      .finally(() => {
        loadedCount++;
        emit("loading");
      });

  let city: City | null = null;
  let town: Town | null = null;
  let grid: WalkGrid | null = null;
  let spots: { x: number; z: number }[] = [];
  let pack: GLTF | null = null;
  let player: Actor | null = null;
  const townsfolk: (Actor & { home: { x: number; z: number }; target: THREE.Vector2; wait: number })[] = [];
  const itemMeshes: THREE.Object3D[] = [];
  const treatModels: Partial<Record<Treat, THREE.Object3D | undefined>> = {};
  const stallMarkers: THREE.Mesh[] = [];
  const stampMarkers: THREE.Object3D[] = [];
  const signs: { sprite: THREE.Sprite; canvas: HTMLCanvasElement; key: string }[] = [];
  let arrow: THREE.Mesh | null = null;
  let minimap: ReturnType<typeof createMinimap> | null = null;
  const fireworks = createFireworks(scene, new THREE.Vector3(0, 0, 96));
  let phase: KawaiiPhase = "loading";
  let disposed = false;
  let paused = false;
  let mapView = false;
  let character = 0;
  let seed = Math.floor(Math.random() * 2 ** 31);

  // Entrées : clavier (flèches, ZQSD, WASD), manette, joystick tactile.
  const keys = new Set<string>();
  const onKeyDown = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
    keys.add(k);
  };
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
  const onBlur = () => keys.clear();
  container.addEventListener("keydown", onKeyDown);
  container.addEventListener("keyup", onKeyUp);
  container.addEventListener("blur", onBlur);
  let touch = { x: 0, y: 0 };
  let touchRun = false;
  const held = (...list: string[]) => list.some((k) => keys.has(k));
  const sample = (): Input => {
    let x = (held("arrowright", "d") ? 1 : 0) - (held("arrowleft", "a", "q") ? 1 : 0);
    let y = (held("arrowup", "w", "z") ? 1 : 0) - (held("arrowdown", "s") ? 1 : 0);
    let run = held("shift", " ") || touchRun;
    const pad = Array.from(navigator.getGamepads?.() ?? []).find((p) => p?.connected);
    if (pad) {
      if (Math.hypot(pad.axes[0] ?? 0, pad.axes[1] ?? 0) > 0.15) {
        x = pad.axes[0] ?? 0;
        y = -(pad.axes[1] ?? 0);
      }
      run ||= !!pad.buttons[0]?.pressed || (pad.buttons[7]?.value ?? 0) > 0.3;
    }
    if (Math.hypot(touch.x, touch.y) > 0.1) {
      x = touch.x;
      y = touch.y;
    }
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    // Caméra tournée vers le nord (+z) : « droite » à l'écran va vers −x.
    return { x: -x, z: y, run };
  };

  let announcementId = 0;
  let announcement: KawaiiState["announcement"] = null;
  const announce = (title: string, message: string) => {
    announcement = { id: ++announcementId, title, message };
  };
  const describe = (order: Order) =>
    TREATS.filter((t) => order[t] > 0)
      .map((t) => `${order[t]} ${TREAT_NAMES[t].toLowerCase()}${order[t] > 1 && t !== "ramen" && t !== "takoyaki" ? "s" : ""}`)
      .join(", ");
  const yenText = (n: number) => `${n.toLocaleString("fr-FR")} ¥`;

  /** Destination conseillée : stand dont la commande est prête, sinon friandise utile la plus proche, sinon stand le plus pressé. */
  const pickTarget = (): { label: string; x: number; z: number } | null => {
    if (!town) return null;
    const p = town.player;
    const count = (t: Treat) => p.carried.filter((c) => c === t).length;
    const open = town.stalls.filter((s) => s.order);
    const dist = (o: { x: number; z: number }) => Math.hypot(o.x - p.x, o.z - p.z);
    const ready = open.filter((s) => TREATS.every((t) => count(t) >= s.order![t])).sort((a, b) => dist(a) - dist(b))[0];
    if (ready) return { label: STALL_NAMES[ready.id], x: ready.x, z: ready.z };
    const need = (t: Treat) => open.reduce((n, s) => n + s.order![t], 0) - count(t);
    if (p.carried.length < CARRY_MAX) {
      const item = town.items.filter((i) => i.readyTick <= town!.tick && need(i.treat) > 0).sort((a, b) => dist(a) - dist(b))[0];
      if (item) return { label: TREAT_NAMES[item.treat], x: item.x, z: item.z };
    }
    const urgent = [...open].sort((a, b) => a.left - b.left)[0];
    return urgent ? { label: STALL_NAMES[urgent.id], x: urgent.x, z: urgent.z } : null;
  };

  let resultSent = false;
  let lastEmitted = "";
  let lastEmitAt = 0;
  const emit = (next: KawaiiPhase, force = true) => {
    phase = next;
    const now = performance.now();
    if (!force && now - lastEmitAt < 100) return;
    lastEmitAt = now;
    const carried: Record<Treat, number> = { strawberry: 0, avocado: 0, ramen: 0, takoyaki: 0 };
    for (const t of town?.player.carried ?? []) carried[t]++;
    const tick = town?.tick ?? 0;
    const p = town?.player ?? { x: 0, z: 0 };
    const target = phase === "playing" ? pickTarget() : null;
    const state: KawaiiState = {
      phase,
      loaded: Math.min(1, loadedCount / totalCount),
      clock: clockAt(town?.progress() ?? 0),
      secondsLeft: town?.secondsLeft() ?? GAME_SECONDS,
      yen: town?.yen ?? 0,
      goals: GOALS,
      stars: town?.stars() ?? 0,
      delivered: town?.delivered ?? 0,
      missed: town?.missed ?? 0,
      combo: town?.combo ?? 0,
      multiplier: town?.multiplier() ?? 1,
      rush: town?.rush() ?? false,
      boostSeconds: Math.ceil((town?.boostTicks ?? 0) / SIM_HZ),
      vendingReadyIn: Math.max(0, Math.ceil(((town?.boostReadyTick ?? 0) - tick) / SIM_HZ)),
      carried,
      carryMax: CARRY_MAX,
      stalls: (town?.stalls ?? []).map((st) => ({
        id: st.id,
        name: STALL_NAMES[st.id],
        order: st.order ? { ...st.order } : null,
        secondsLeft: st.order ? Math.ceil(st.left / SIM_HZ) : 0,
        patience: st.order ? Math.round((st.left / st.patience) * 20) / 20 : 0,
        distance: Math.round(Math.hypot(st.x - p.x, st.z - p.z) / 5) * 5,
        direction: direction(p, st),
      })),
      stamps: (city?.stamps ?? []).map((s, i) => ({ id: s.id, name: STAMP_NAMES[s.id], taken: town?.stamps[i]?.taken ?? false })),
      target: target ? { label: target.label, distance: Math.round(Math.hypot(target.x - p.x, target.z - p.z) / 5) * 5, direction: direction(p, target) } : null,
      mapView,
      announcement,
    };
    const key = JSON.stringify(state);
    if (key !== lastEmitted) {
      lastEmitted = key;
      opts.onState(state);
    }
  };

  const play = (who: Actor, name: string) => {
    if (who.current === name || !who.actions[name]) return;
    who.actions[who.current]?.fadeOut(0.2);
    who.actions[name]!.reset().fadeIn(0.2).play();
    who.current = name;
  };

  let clips: THREE.AnimationClip[] | null = null;
  const rigClips = (gltf: GLTF) =>
    (clips ??= [...new Map(gltf.animations.map((c) => [c.name, c])).values()].map((c) => {
      const copy = c.clone();
      for (const t of copy.tracks) t.name = t.name.replace(/_\d+\./, ".");
      return copy;
    }));

  const makeActor = (index: number): Actor | null => {
    if (!pack) return null;
    const roots = pack.scene.children.filter((c) => c.name.startsWith("character-"));
    const src = roots[index % roots.length];
    if (!src) return null;
    const root = cloneSkinned(src);
    root.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = !lowPower;
      // Le loader suffixe les os homonymes des 12 personnages (torso_3…) : on ramène tout au même rig.
      o.name = o.name.replace(/_\d+$/, "");
    });
    const box = new THREE.Box3().setFromObject(root);
    root.scale.setScalar(1.7 / (box.max.y - box.min.y || 1));
    const mixer = new THREE.AnimationMixer(root);
    const actions: Record<string, THREE.AnimationAction> = {};
    for (const clip of rigClips(pack)) actions[clip.name] = mixer.clipAction(clip);
    actions.idle?.play();
    dynamic.add(root);
    return { root, mixer, actions, current: "idle" };
  };

  const randomWalkable = (rand: () => number, around?: { x: number; z: number }, radius = 14) => {
    for (let k = 0; k < 400 && grid; k++) {
      const x = around ? around.x + (rand() * 2 - 1) * radius : grid.minX + rand() * grid.cols * grid.cell;
      const z = around ? around.z + (rand() * 2 - 1) * radius : grid.minZ + rand() * grid.rows * grid.cell;
      if (walkable(grid, x, z)) return new THREE.Vector2(x, z);
    }
    return new THREE.Vector2(around?.x ?? 0, around?.z ?? 0);
  };
  const groundY = (x: number, z: number) => {
    if (!grid) return 0;
    const c = Math.floor((x - grid.minX) / grid.cell);
    const r = Math.floor((z - grid.minZ) / grid.cell);
    return c >= 0 && r >= 0 && c < grid.cols && r < grid.rows ? grid.height[r * grid.cols + c]! : 0;
  };

  /** Enseigne flottante au-dessus d'un stand : la commande en emojis et la patience restante. */
  const drawSign = (i: number) => {
    const sign = signs[i];
    const st = town?.stalls[i];
    if (!sign || !st) return;
    const frac = st.order ? st.left / st.patience : 0;
    const key = st.order ? `${JSON.stringify(st.order)}|${Math.ceil(frac * 24)}` : "wait";
    if (key === sign.key) return;
    sign.key = key;
    sign.sprite.visible = !!st.order;
    if (!st.order) return;
    const ctx = sign.canvas.getContext("2d")!;
    const w = sign.canvas.width;
    const h = sign.canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(42, 20, 34, 0.88)";
    ctx.beginPath();
    ctx.roundRect(4, 4, w - 8, h - 8, 28);
    ctx.fill();
    ctx.strokeStyle = STALL_COLORS[st.id];
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const glyphs = TREATS.flatMap((t) => Array<string>(st.order![t]).fill(TREAT_GLYPHS[t]));
    ctx.font = "50px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif";
    glyphs.forEach((g, k) => ctx.fillText(g, w / 2 + (k - (glyphs.length - 1) / 2) * 58, h / 2 - 16));
    ctx.fillStyle = "rgba(255,255,255,0.25)";
    ctx.fillRect(28, h - 36, w - 56, 14);
    ctx.fillStyle = frac > 0.5 ? "#9be564" : frac > 0.25 ? "#ffd166" : "#ff6b81";
    ctx.fillRect(28, h - 36, (w - 56) * frac, 14);
    (sign.sprite.material as THREE.SpriteMaterial).map!.needsUpdate = true;
  };

  const spawnTownsfolk = () => {
    if (!city) return;
    const rand = Math.random;
    for (let i = 0; i < (lowPower ? 7 : 14); i++) {
      const home = city.hangouts[i % city.hangouts.length]!;
      const folk = makeActor((i + 1) % CHARACTER_COUNT);
      if (!folk) continue;
      const p = randomWalkable(rand, home, 8);
      folk.root.position.set(p.x, groundY(p.x, p.y), p.y);
      townsfolk.push({ ...folk, home, target: randomWalkable(rand, home), wait: rand() * 3 });
    }
  };

  const placeItems = () => {
    if (!town) return;
    for (const m of itemMeshes) dynamic.remove(m);
    itemMeshes.length = 0;
    for (const item of town.items) {
      const holder = new THREE.Group();
      const model = treatModels[item.treat];
      if (model) holder.add(model.clone(true));
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = -0.62;
      holder.add(ring);
      holder.position.set(item.x, item.y + 0.7, item.z);
      dynamic.add(holder);
      itemMeshes.push(holder);
    }
  };
  const ringGeo = keep(new THREE.RingGeometry(0.55, 0.7, 32).rotateX(-Math.PI / 2));
  const ringMat = keep(new THREE.MeshBasicMaterial({ color: "#ff8fc7", transparent: true, opacity: 0.85 }));

  const newTown = () => {
    if (!grid || !city) return;
    town = createTown({ grid, spawn: city.spawn, stalls: city.stalls, stamps: city.stamps, vending: city.vending, spots, seed: seed++ });
    announcement = null;
    resultSent = false;
    fireworks.stop();
    for (const sign of signs) sign.key = "";
    placeItems();
    if (player) dynamic.remove(player.root);
    player = makeActor(character);
    if (player) player.root.position.set(city.spawn.x, 0, city.spawn.z);
    camPos.set(city.spawn.x, 12, city.spawn.z - 13);
    camLook.set(city.spawn.x, 1, city.spawn.z + 2);
  };

  /** Ramène un modèle à une taille donnée, posé au sol et centré, dans un groupe neutre réutilisable. */
  const normalized = (obj: THREE.Object3D | undefined, height: number) => {
    if (!obj) return undefined;
    const o = obj.clone(true);
    o.position.set(0, 0, 0);
    o.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(o);
    const s = height / (box.max.y - box.min.y || 1);
    const c = box.getCenter(new THREE.Vector3());
    o.scale.multiplyScalar(s);
    o.position.set(-c.x * s, -box.min.y * s, -c.z * s);
    const g = new THREE.Group();
    g.add(o);
    return g;
  };

  const build = async () => {
    const paths = {
      street: "environment/kawaii_town_street.glb",
      oldTown: "environment/kawaii_old_town.glb",
      station: "environment/kawaii_station.glb",
      pagoda: "environment/kawaii_pagoda.glb",
      bellHall: "environment/kawaii_bell_hall.glb",
      torii: "environment/kawaii_great_torii.glb",
      shrineBridge: "props/kawaii_shrine_bridge.glb",
      kawazuya: "environment/kawaii_restaurant_kawazuya.glb",
      inakaya: "environment/kawaii_restaurant_inakaya.glb",
      shibuya: "environment/kawaii_shibuya_shops.glb",
      neon: "props/kawaii_neon_billboard.glb",
      neonLettering: "props/kawaii_neon_lettering.glb",
      hachiko: "props/kawaii_hachiko.glb",
      train: "props/kawaii_metro_train.glb",
      toro: "props/kawaii_toro.glb",
      andon: "props/kawaii_andon.glb",
      stoneLantern: "props/japanese_stone_lantern.glb",
      paperLantern: "props/japanese_paper_lantern.glb",
      sakura: "vegetation/sakura_tree_low_poly.glb",
      pole: "props/japanese_electric_pole.glb",
      flower: "props/japanese_flower_store.glb",
      truck: "props/kawaii_food_truck.glb",
      yatai: "props/kawaii_yatai.glb",
      kakigori: "props/kawaii_kakigori_stall.glb",
      vending: "props/kawaii_vending_machine.glb",
      restaurantBits: "props/kaykit_restaurant_bits.glb",
    } satisfies Record<keyof CityModels, string>;
    const extra = ["items/kawaii_strawberry.glb", "items/kawaii_avocado.glb", "items/kawaii_takoyaki.glb", "characters/kawaii_mini_characters.glb"];
    totalCount = Object.keys(paths).length + extra.length;
    const entries = await Promise.all(Object.entries(paths).map(async ([k, p]) => [k, await load(p)] as const));
    const [strawberry, avocado, takoyaki, characters] = await Promise.all(extra.map(load));
    if (disposed) return;
    const models = Object.fromEntries(entries) as CityModels;
    if (!models.street || !characters) {
      opts.onError("assets");
      return;
    }
    pack = characters;
    city = buildCity(world, models, lowPower, keep);
    world.updateMatrixWorld(true);
    grid = buildWalkGrid(renderer, scene, AREA, city.spawn);

    // Emplacements des friandises : cases praticables bien réparties, loin des stands et bornes.
    const rand = (() => {
      let k = 77;
      return () => (k = (k * 16807) % 2147483647) / 2147483647;
    })();
    const avoid = [...city.stalls, ...city.stamps, ...city.vending];
    spots = [];
    for (let k = 0; k < 20000 && spots.length < (lowPower ? 40 : 56); k++) {
      const p = randomWalkable(rand);
      if (avoid.some((st) => Math.hypot(p.x - st.x, p.y - st.z) < 4)) continue;
      if (spots.some((o) => Math.hypot(o.x - p.x, o.z - p.y) < 9)) continue;
      spots.push({ x: p.x, z: p.y });
    }
    const ramen = models.restaurantBits?.scene.children.find((c) => c.name === "stew_bowl");
    treatModels.strawberry = normalized(strawberry?.scene, 0.75);
    treatModels.avocado = normalized(avocado?.scene, 0.75);
    treatModels.ramen = normalized(ramen, 0.55);
    treatModels.takoyaki = normalized(takoyaki?.scene, 0.45);

    // Anneau et enseigne de chaque stand ; borne rouge de chaque tampon ; flèche de guidage.
    const markerGeo = keep(new THREE.RingGeometry(2.6, 3.2, 48).rotateX(-Math.PI / 2));
    for (const st of city.stalls) {
      const marker = new THREE.Mesh(markerGeo, keep(new THREE.MeshBasicMaterial({ color: STALL_COLORS[st.id], transparent: true, opacity: 0.75 })));
      marker.position.set(st.x, 0.05, st.z);
      dynamic.add(marker);
      stallMarkers.push(marker);
      const canvas = document.createElement("canvas");
      canvas.width = 320;
      canvas.height = 140;
      const map = keep(new THREE.CanvasTexture(canvas));
      map.colorSpace = THREE.SRGBColorSpace;
      const sprite = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map, depthTest: false, fog: false })));
      sprite.scale.set(3.6, 1.6, 1);
      sprite.position.set(st.x, st.sign, st.z);
      sprite.renderOrder = 10;
      dynamic.add(sprite);
      signs.push({ sprite, canvas, key: "" });
    }
    const stampGeo = keep(new THREE.CylinderGeometry(0.5, 0.6, 1.1, 20));
    const stampMat = keep(new THREE.MeshStandardMaterial({ color: "#e8414a", roughness: 0.5, emissive: new THREE.Color("#ff6b6b"), emissiveIntensity: 0.4 }));
    const stampRing = keep(new THREE.RingGeometry(2.2, 2.7, 48).rotateX(-Math.PI / 2));
    const stampRingMat = keep(new THREE.MeshBasicMaterial({ color: "#ffd166", transparent: true, opacity: 0.8 }));
    for (const s of city.stamps) {
      const g = new THREE.Group();
      const post = new THREE.Mesh(stampGeo, stampMat);
      post.position.y = 0.55;
      post.castShadow = !lowPower;
      const ring = new THREE.Mesh(stampRing, stampRingMat);
      ring.position.y = 0.06;
      g.add(post, ring);
      g.position.set(s.x, groundY(s.x, s.z), s.z);
      dynamic.add(g);
      stampMarkers.push(g);
    }
    const arrowShape = new THREE.Shape();
    arrowShape.moveTo(0, 1.1);
    arrowShape.lineTo(0.7, 0.1);
    arrowShape.lineTo(0.25, 0.1);
    arrowShape.lineTo(0.25, -0.8);
    arrowShape.lineTo(-0.25, -0.8);
    arrowShape.lineTo(-0.25, 0.1);
    arrowShape.lineTo(-0.7, 0.1);
    arrowShape.closePath();
    arrow = new THREE.Mesh(
      keep(new THREE.ShapeGeometry(arrowShape).rotateX(-Math.PI / 2)),
      keep(new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide })),
    );
    arrow.renderOrder = 5;
    dynamic.add(arrow);

    if (opts.minimap) minimap = createMinimap(opts.minimap, grid);
    spawnTownsfolk();
    newTown();
    emit("ready");
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };

  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  const resize = () => {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    camera.aspect = w / h;
    camera.fov = camera.aspect < 1 ? 64 : 50;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  /** Lumière, ciel et lanternes selon l'avancée de la journée. */
  const tmp = new THREE.Color();
  const applyDaylight = (p: number) => {
    let i = 0;
    while (i < DAY_KEYS.length - 2 && p > DAY_KEYS[i + 1]!.p) i++;
    const a = DAY_KEYS[i]!;
    const b = DAY_KEYS[i + 1]!;
    const t = THREE.MathUtils.clamp((p - a.p) / (b.p - a.p), 0, 1);
    const mix = (x: string, y: string, out: THREE.Color) => out.set(x).lerp(tmp.set(y), t);
    mix(a.top, b.top, skyMat.uniforms.uTop!.value);
    mix(a.horizon, b.horizon, skyMat.uniforms.uHorizon!.value);
    skyMat.uniforms.uNight!.value = THREE.MathUtils.lerp(a.night, b.night, t);
    mix(a.sun, b.sun, sun.color);
    sun.intensity = THREE.MathUtils.lerp(a.sunI, b.sunI, t);
    hemi.intensity = THREE.MathUtils.lerp(a.hemi, b.hemi, t);
    fog.color.copy(skyMat.uniforms.uHorizon!.value);
    const night = THREE.MathUtils.smoothstep(p, 0.72, 0.98);
    for (const m of city?.glow ?? []) m.emissiveIntensity = night * 2.2;
  };

  let raf = 0;
  let mapRendered = false;
  let mapRenderedAt = 0;
  let last = performance.now();
  let acc = 0;
  let time = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (paused || !town || !player || !city) return;
    time += dt;
    const playing = phase === "playing";
    if (playing && !mapView) {
      acc += dt;
      while (acc >= STEP) {
        town.step(sample());
        acc -= STEP;
        handleEvents();
      }
    } else acc = 0;

    const p = town.player;
    player.root.position.set(p.x, p.y, p.z);
    player.root.rotation.y = p.heading;
    if (player.current !== "emote-yes" || player.actions["emote-yes"]?.isRunning() === false)
      play(player, phase === "finished" ? "emote-yes" : p.speed > 5 ? "sprint" : p.speed > 0.3 ? "walk" : "idle");
    player.mixer.update(dt);

    for (const f of townsfolk) {
      const pos = new THREE.Vector2(f.root.position.x, f.root.position.z);
      if (f.wait > 0) {
        f.wait -= dt;
        play(f, "idle");
      } else {
        const d = f.target.clone().sub(pos);
        if (d.length() < 0.4) {
          f.wait = 2 + Math.random() * 5;
          f.target = randomWalkable(Math.random, f.home);
        } else {
          const step = d.normalize().multiplyScalar(dt * 1.5);
          const nx = pos.x + step.x;
          const nz = pos.y + step.y;
          if (grid && walkable(grid, nx, nz)) {
            f.root.position.set(nx, groundY(nx, nz), nz);
            f.root.rotation.y = Math.atan2(step.x, step.y);
            play(f, "walk");
          } else f.target = randomWalkable(Math.random, f.home);
        }
      }
      f.mixer.update(dt);
    }

    town.items.forEach((item, i) => {
      const mesh = itemMeshes[i];
      if (!mesh) return;
      mesh.visible = item.readyTick <= town!.tick;
      mesh.position.y = item.y + 0.7 + (opts.reducedMotion ? 0 : Math.sin(time * 2.5 + i) * 0.12);
      if (!opts.reducedMotion) mesh.rotation.y = time * 1.5 + i;
    });
    const pulse = opts.reducedMotion ? 0.75 : 0.5 + 0.3 * Math.sin(time * 4);
    stallMarkers.forEach((m, i) => {
      m.visible = !!town!.stalls[i]?.order;
      (m.material as THREE.MeshBasicMaterial).opacity = pulse;
    });
    stampMarkers.forEach((m, i) => {
      m.visible = !town!.stamps[i]?.taken;
      if (!opts.reducedMotion) m.children[0]!.position.y = 0.55 + Math.sin(time * 2 + i) * 0.1;
    });
    town.stalls.forEach((_, i) => drawSign(i));
    const target = playing ? pickTarget() : null;
    if (arrow) {
      arrow.visible = !!target && !mapView && Math.hypot(target.x - p.x, target.z - p.z) > 4;
      if (target) {
        const a = Math.atan2(target.x - p.x, target.z - p.z);
        arrow.position.set(p.x + Math.sin(a) * 2.2, p.y + 0.08, p.z + Math.cos(a) * 2.2);
        arrow.rotation.y = a + Math.PI;
      }
    }
    city.update(time);
    applyDaylight(phase === "ready" ? 0 : town.progress());
    fireworks.update(time, dt);
    if (phase === "finished" && town.stars() > 0 && Math.random() < dt * 1.6) audio.boom();

    // Caméra trois-quarts derrière le joueur ; vue carte : toute la ville vue de haut ; fin : vers le feu d'artifice.
    const portrait = camera.aspect < 1;
    let want: THREE.Vector3;
    let look: THREE.Vector3;
    scene.fog = mapView ? null : fog;
    if (mapView) {
      const span = Math.max(AREA.maxX - AREA.minX, AREA.maxZ - AREA.minZ);
      want = new THREE.Vector3(0, span * (portrait ? 1.6 : 1), (AREA.minZ + AREA.maxZ) / 2 - 20);
      look = new THREE.Vector3(0, 0, (AREA.minZ + AREA.maxZ) / 2);
    } else if (phase === "finished") {
      want = new THREE.Vector3(p.x, p.y + 6, p.z - 10);
      look = new THREE.Vector3(p.x * 0.5, 30, 96);
    } else {
      want = new THREE.Vector3(p.x, p.y + (portrait ? 14 : 11), p.z - (portrait ? 14 : 12));
      look = new THREE.Vector3(p.x, p.y + 1, p.z + 2);
    }
    camPos.lerp(want, 1 - Math.exp(-dt * 4));
    camLook.lerp(look, 1 - Math.exp(-dt * 5));
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    const shadowSpan = mapView ? 110 : 32;
    if (sun.shadow.camera.right !== shadowSpan) {
      Object.assign(sun.shadow.camera, { left: -shadowSpan, right: shadowSpan, top: shadowSpan, bottom: -shadowSpan, far: mapView ? 400 : 160 });
      sun.shadow.camera.updateProjectionMatrix();
    }
    const focus = mapView ? new THREE.Vector3(0, 0, (AREA.minZ + AREA.maxZ) / 2) : new THREE.Vector3(p.x, 0, p.z);
    sun.position.set(focus.x + 30 * (mapView ? 3 : 1), (50 - town.progress() * 30) * (mapView ? 3 : 1), focus.z - 18 * (mapView ? 3 : 1));
    sun.target.position.copy(focus);
    sky.position.copy(camera.position);
    skyMat.uniforms.uTime!.value = time;
    // Vue carte : la ville entière à l'écran. Ombres calculées une seule fois et 10 images/s suffisent, la scène bouge peu.
    renderer.shadowMap.autoUpdate = !mapView;
    if (mapView && !mapRendered) renderer.shadowMap.needsUpdate = true;
    if (!mapView || time - mapRenderedAt > 0.1 || !mapRendered) {
      renderer.render(scene, camera);
      mapRenderedAt = time;
    }
    mapRendered = mapView;

    if (minimap && Math.floor(time * 10) !== Math.floor((time - dt) * 10)) {
      const markers: MinimapMarker[] = [];
      town.stalls.forEach((s) => s.order && markers.push({ x: s.x, z: s.z, color: STALL_COLORS[s.id], label: STALL_LETTERS[s.id], size: 1.4 }));
      town.stamps.forEach((s) => !s.taken && markers.push({ x: s.x, z: s.z, color: "#e8414a", label: "印", size: 1.2 }));
      city.vending.forEach((v) => markers.push({ x: v.x, z: v.z, color: "#9be564", size: 0.7 }));
      if (target) markers.push({ x: target.x, z: target.z, color: "#ffffff", size: 0.6 });
      minimap.draw(p, markers);
    }

    if (town.finished && phase === "playing") {
      emit("finished");
      if (town.stars() > 0) fireworks.start(time);
    } else emit(phase, false);
    if (phase === "finished" && !resultSent) {
      resultSent = true;
      opts.sdk.analytics.track({ type: "game_finished", game: "kawaii-town", track: "matsuri", durationMs: GAME_SECONDS * 1000 });
      opts.onResult({ yen: town.yen, stars: town.stars(), delivered: town.delivered, missed: town.missed, stamps: town.stamps.filter((s) => s.taken).map((s) => s.id) });
    }
  };

  const handleEvents = () => {
    if (!town || !player) return;
    for (const e of town.takeEvents()) {
      if (e.type === "pickup") {
        audio.pickup();
        announce("", `${TREAT_NAMES[e.treat]} ramassé${e.treat === "strawberry" ? "e" : ""}.`);
      } else if (e.type === "full") audio.full();
      else if (e.type === "delivered") {
        audio.deliver();
        play(player, "emote-yes");
        const extra = [e.multiplier > 1 ? `×${e.multiplier}` : "", e.rush ? "rush" : ""].filter(Boolean).join(", ");
        announce(`+${yenText(e.yen)}`, `${STALL_NAMES[e.stall]} servi : ${yenText(e.yen)}, dont ${yenText(e.tip)} de pourboire${extra ? ` (${extra})` : ""}.`);
      } else if (e.type === "expired") {
        audio.full();
        announce("Trop tard…", `${STALL_NAMES[e.stall]} : commande perdue, le combo retombe.`);
      } else if (e.type === "order") announce("", `${STALL_NAMES[e.stall]} commande ${describe(e.order)}.`);
      else if (e.type === "stamp") {
        audio.stamp();
        announce("Tampon !", `Tampon « ${STAMP_NAMES[e.stamp]} » ajouté au carnet : +${yenText(e.yen)}.`);
      } else if (e.type === "star") {
        audio.star();
        announce("★".repeat(e.stars), `Objectif ${e.stars} étoile${e.stars > 1 ? "s" : ""} atteint !`);
      } else if (e.type === "rush") announce(e.on ? "Rush de midi !" : "", e.on ? "Rush de midi : tous les gains sont multipliés par 1,5." : "Fin du rush de midi.");
      else if (e.type === "boost") {
        audio.pickup();
        announce("Turbo !", "Boisson fraîche : vitesse augmentée pendant 7 secondes.");
      } else if (e.type === "end") {
        audio.end();
        announce(e.stars > 0 ? "Feu d'artifice !" : "Fin de la journée", `19 h : la journée se termine avec ${yenText(e.yen)}.`);
      }
    }
  };

  emit("loading");
  void build();

  return {
    start(index) {
      character = Math.max(0, Math.min(CHARACTER_COUNT - 1, Math.floor(index)));
      newTown();
      if (!town) return;
      announce("Le matsuri commence !", `Servez les stands et récoltez ${yenText(GOALS[0])} pour une étoile avant 19 h.`);
      emit("playing");
      keys.clear();
      container.focus();
    },
    restart() {
      newTown();
      if (!town) return;
      announce("Nouvelle journée !", "Les stands rouvrent.");
      emit("playing");
      keys.clear();
    },
    setPaused(v) {
      paused = v;
      if (!v) last = performance.now();
    },
    setMuted(m) {
      audio.muted = m;
    },
    setMapView(on) {
      mapView = on;
      emit(phase);
    },
    setTouch(stick, run) {
      touch = stick;
      touchRun = run;
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      container.removeEventListener("keydown", onKeyDown);
      container.removeEventListener("keyup", onKeyUp);
      container.removeEventListener("blur", onBlur);
      audio.dispose();
      fireworks.dispose();
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          for (const m of [o.material].flat()) (m as THREE.Material).dispose();
        }
      });
      for (const d of disposables) d.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
