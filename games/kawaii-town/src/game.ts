import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import type { NexusGameSDK } from "@nexus/game-sdk";
import { buildWalkGrid } from "./scene/walkgrid";
import { CARRY_MAX, IDLE, SIM_HZ, STALL_NAMES, TREATS, TREAT_NAMES, createTown, walkable, type Input, type Order, type StallId, type Town, type Treat, type WalkGrid } from "./sim";

const STEP = 1 / SIM_HZ;
/** Longueur visée de la ruelle du diorama (m) : il est modélisé à une échelle arbitraire. */
const STREET_LENGTH = 50;
const PLAZA = 26;

export type KawaiiPhase = "loading" | "playing" | "finished";

export interface KawaiiStall {
  id: StallId;
  name: string;
  order: Order | null;
  /** Secondes de patience restantes, et part restante (0 à 1). */
  secondsLeft: number;
  patience: number;
}

export interface KawaiiState {
  phase: KawaiiPhase;
  secondsLeft: number;
  score: number;
  delivered: number;
  missed: number;
  combo: number;
  multiplier: number;
  /** Secondes de turbo restantes, et avant que le distributeur soit de nouveau prêt. */
  boostSeconds: number;
  vendingReadyIn: number;
  carried: Record<Treat, number>;
  carryMax: number;
  stalls: KawaiiStall[];
  announcement: { id: number; title: string; message: string } | null;
}

export interface KawaiiResult {
  score: number;
  delivered: number;
  missed: number;
}

export const TREAT_GLYPHS: Record<Treat, string> = { strawberry: "🍓", avocado: "🥑", ramen: "🍜", takoyaki: "🐙" };
const STALL_COLORS: Record<StallId, string> = { truck: "#ffd166", yatai: "#ff8fab", kakigori: "#7fd8ff" };

export interface KawaiiMountOptions {
  sdk: NexusGameSDK;
  assetBase: string;
  reducedMotion: boolean;
  onState(state: KawaiiState): void;
  onError(error: "webgl" | "assets"): void;
  onResult(result: KawaiiResult): void;
}

export interface KawaiiHandle {
  restart(): void;
  setPaused(paused: boolean): void;
  setMuted(muted: boolean): void;
  /** Joystick tactile : direction écran (x vers la droite, y vers le haut), longueur ≤ 1. */
  setTouch(stick: { x: number; y: number }, run: boolean): void;
  dispose(): void;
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
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(vec3(1.0, 0.86, 0.9), vec3(0.55, 0.78, 1.0), pow(h, 0.6));
  vec2 uv = d.xz / (d.y + 0.3) * 1.4 + vec2(uTime * 0.008, 0.0);
  float c = noise(uv) * 0.6 + noise(uv * 2.3) * 0.4;
  col = mix(col, vec3(1.0, 0.97, 0.99), smoothstep(0.55, 0.78, c) * smoothstep(0.03, 0.3, d.y) * 0.85);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Sons de carillon synthétisés : rien à télécharger. */
function createAudio() {
  let ctx: AudioContext | null = null;
  let muted = false;
  const tone = (freq: number, at: number, dur: number, gain = 0.08) => {
    if (muted) return;
    ctx ??= new AudioContext();
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "triangle";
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
    end: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.16, 0.5)),
    dispose: () => void ctx?.close(),
  };
}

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
  scene.fog = new THREE.Fog("#ffe6ef", 70, 170);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(d: T) => (disposables.push(d), d);
  const audio = createAudio();

  const skyMat = keep(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader: "varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: SKY_FRAG,
    }),
  );
  const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(300, 32, 16)), skyMat);
  sky.renderOrder = -1;
  scene.add(sky);
  scene.add(new THREE.HemisphereLight("#fff0f6", "#a6d98c", 1.5));
  const sun = new THREE.DirectionalLight("#fff4e0", 2.6);
  sun.castShadow = !lowPower;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 140 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);

  // Le monde statique (sol, ruelle, places) est assemblé ici ; les personnages et friandises viennent après la grille.
  const world = new THREE.Group();
  scene.add(world);
  const groundMat = keep(new THREE.MeshStandardMaterial({ color: "#f3d9c4", roughness: 0.95 }));
  const ground = new THREE.Mesh(keep(new THREE.PlaneGeometry(240, 260).rotateX(-Math.PI / 2)), groundMat);
  ground.receiveShadow = true;
  world.add(ground);
  const lawnMat = keep(new THREE.MeshStandardMaterial({ color: "#a8dd8c", roughness: 1 }));
  for (const z of [-1, 1]) {
    const lawn = new THREE.Mesh(keep(new THREE.CircleGeometry(PLAZA * 0.62, 48).rotateX(-Math.PI / 2)), lawnMat);
    lawn.position.set(0, 0.01, z * (STREET_LENGTH / 2 + PLAZA * 0.55));
    lawn.receiveShadow = true;
    world.add(lawn);
  }

  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const load = (path: string) => loader.loadAsync(`${opts.assetBase}/${path}`).catch(() => null);
  const shadowed = (o: THREE.Object3D) => {
    o.traverse((c) => {
      if (c instanceof THREE.Mesh) {
        c.castShadow = !lowPower;
        c.receiveShadow = true;
      }
    });
    return o;
  };
  /** Clone posé au sol, ramené à `height` m, centré sur (x, z). */
  const place = (gltf: GLTF | null, x: number, z: number, height: number, rot = 0, parent: THREE.Object3D = world) => {
    if (!gltf) return null;
    const o = gltf.scene.clone(true);
    const box = new THREE.Box3().setFromObject(o);
    const s = height / (box.max.y - box.min.y || 1);
    o.scale.setScalar(s);
    const c = box.getCenter(new THREE.Vector3());
    const pivot = new THREE.Group();
    o.position.set(-c.x * s, -box.min.y * s, -c.z * s);
    pivot.add(o);
    pivot.position.set(x, 0, z);
    pivot.rotation.y = rot;
    parent.add(shadowed(pivot));
    return pivot;
  };

  let town: Town | null = null;
  let grid: WalkGrid | null = null;
  let spawn = { x: 0, z: -STREET_LENGTH / 2 - PLAZA * 0.45 };
  let stallsAt: { id: StallId; x: number; z: number }[] = [];
  let vendingAt = { x: 0, z: 0 };
  let spots: { x: number; z: number }[] = [];
  let player: { root: THREE.Object3D; mixer: THREE.AnimationMixer; actions: Record<string, THREE.AnimationAction>; current: string } | null = null;
  const townsfolk: { root: THREE.Object3D; mixer: THREE.AnimationMixer; actions: Record<string, THREE.AnimationAction>; target: THREE.Vector2; wait: number; current: string }[] = [];
  const itemMeshes: THREE.Object3D[] = [];
  const treatModels: Partial<Record<Treat, GLTF>> = {};
  const markers: THREE.Mesh[] = [];
  const signs: { sprite: THREE.Sprite; canvas: HTMLCanvasElement; key: string }[] = [];
  let disposed = false;
  let paused = false;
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
    // Caméra fixe tournée vers +z : « haut » à l'écran avance vers +z, « droite » vers −x.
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

  const newTown = () => {
    if (!grid) return;
    town = createTown({ grid, spawn, stalls: stallsAt, vending: vendingAt, spots, seed: seed++ });
    announcement = null;
    resultSent = false;
    if (player) {
      player.root.position.set(spawn.x, 0, spawn.z);
      player.root.rotation.y = 0;
    }
  };

  let resultSent = false;
  let lastEmitted = "";
  const emit = (phase: KawaiiPhase) => {
    const carried: Record<Treat, number> = { strawberry: 0, avocado: 0, ramen: 0, takoyaki: 0 };
    for (const t of town?.player.carried ?? []) carried[t]++;
    const tick = town?.tick ?? 0;
    const state: KawaiiState = {
      phase,
      secondsLeft: town?.secondsLeft() ?? 0,
      score: town?.score ?? 0,
      delivered: town?.delivered ?? 0,
      missed: town?.missed ?? 0,
      combo: town?.combo ?? 0,
      multiplier: town?.multiplier() ?? 1,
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
      })),
      announcement,
    };
    const key = JSON.stringify(state);
    if (key !== lastEmitted) {
      lastEmitted = key;
      opts.onState(state);
    }
  };

  const play = (who: { actions: Record<string, THREE.AnimationAction>; current: string }, name: string) => {
    if (who.current === name || !who.actions[name]) return;
    who.actions[who.current]?.fadeOut(0.2);
    who.actions[name]!.reset().fadeIn(0.2).play();
    who.current = name;
  };

  let clips: THREE.AnimationClip[] | null = null;
  const rigClips = (pack: GLTF) =>
    (clips ??= [...new Map(pack.animations.map((c) => [c.name, c])).values()].map((c) => {
      const copy = c.clone();
      for (const t of copy.tracks) t.name = t.name.replace(/_\d+\./, ".");
      return copy;
    }));

  const character = (pack: GLTF, index: number) => {
    const roots = pack.scene.children.filter((c) => c.name.startsWith("character-"));
    const src = roots[index % roots.length];
    if (!src) return null;
    const root = shadowed(cloneSkinned(src));
    const box = new THREE.Box3().setFromObject(root);
    root.scale.setScalar(1.7 / (box.max.y - box.min.y || 1));
    // Le loader suffixe les os homonymes des 12 personnages (torso_3…) : on ramène tout au même rig.
    root.traverse((o) => (o.name = o.name.replace(/_\d+$/, "")));
    const mixer = new THREE.AnimationMixer(root);
    const actions: Record<string, THREE.AnimationAction> = {};
    for (const clip of rigClips(pack)) actions[clip.name] = mixer.clipAction(clip);
    actions.idle?.play();
    return { root, mixer, actions, current: "idle" };
  };

  const randomWalkable = (rand: () => number) => {
    for (let k = 0; k < 400 && grid; k++) {
      const x = grid.minX + rand() * grid.cols * grid.cell;
      const z = grid.minZ + rand() * grid.rows * grid.cell;
      if (walkable(grid, x, z)) return new THREE.Vector2(x, z);
    }
    return new THREE.Vector2(spawn.x, spawn.z);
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
    const ctx = sign.canvas.getContext("2d")!;
    const w = sign.canvas.width;
    const h = sign.canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(42, 20, 34, 0.85)";
    ctx.beginPath();
    ctx.roundRect(4, 4, w - 8, h - 8, 28);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (!st.order) {
      ctx.font = "600 34px system-ui, sans-serif";
      ctx.fillText("…", w / 2, h / 2);
    } else {
      const glyphs = TREATS.flatMap((t) => Array<string>(st.order![t]).fill(TREAT_GLYPHS[t]));
      ctx.font = "52px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif";
      glyphs.forEach((g, k) => ctx.fillText(g, w / 2 + (k - (glyphs.length - 1) / 2) * 60, h / 2 - 14));
      ctx.fillStyle = "rgba(255,255,255,0.25)";
      ctx.fillRect(28, h - 34, w - 56, 14);
      ctx.fillStyle = frac > 0.5 ? "#9be564" : frac > 0.25 ? "#ffd166" : "#ff6b81";
      ctx.fillRect(28, h - 34, (w - 56) * frac, 14);
    }
    (sign.sprite.material as THREE.SpriteMaterial).map!.needsUpdate = true;
  };

  const build = async () => {
    const [street, truck, flower, sakura, paperLantern, stoneLantern, pole, restaurant, strawberry, avocado, pack, yatai, kakigori, vending, takoyaki] = await Promise.all([
      load("environment/kawaii_town_street.glb"),
      load("props/kawaii_food_truck.glb"),
      load("props/japanese_flower_store.glb"),
      load("vegetation/sakura_tree_low_poly.glb"),
      load("props/japanese_paper_lantern.glb"),
      load("props/japanese_stone_lantern.glb"),
      load("props/japanese_electric_pole.glb"),
      load("props/kaykit_restaurant_bits.glb"),
      load("items/kawaii_strawberry.glb"),
      load("items/kawaii_avocado.glb"),
      load("characters/kawaii_mini_characters.glb"),
      load("props/kawaii_yatai.glb"),
      load("props/kawaii_kakigori_stall.glb"),
      load("props/kawaii_vending_machine.glb"),
      load("items/kawaii_takoyaki.glb"),
    ]);
    if (disposed) return;
    if (!street || !pack) {
      opts.onError("assets");
      return;
    }

    // Ruelle du diorama au centre, ramenée à STREET_LENGTH m de long.
    const s0 = new THREE.Box3().setFromObject(street.scene);
    const scale = STREET_LENGTH / (s0.max.z - s0.min.z || 1);
    const c0 = s0.getCenter(new THREE.Vector3());
    street.scene.scale.setScalar(scale);
    street.scene.position.set(-c0.x * scale, -s0.min.y * scale, -c0.z * scale);
    world.add(shadowed(street.scene));
    // Le sol du diorama devient le niveau 0 : on cherche la hauteur de la ruelle au centre.
    const ray = new THREE.Raycaster(new THREE.Vector3(0, 60, 0), new THREE.Vector3(0, -1, 0));
    world.updateMatrixWorld(true);
    const hit = ray.intersectObject(street.scene, true).find((h) => h.point.y < 5);
    if (hit) street.scene.position.y -= hit.point.y;
    const streetBox = new THREE.Box3().setFromObject(street.scene);
    const south = streetBox.min.z;
    const north = streetBox.max.z;
    spawn = { x: 0, z: south - PLAZA * 0.4 };
    // Points de service devant chaque stand : food truck et kakigōri au sud, yatai au nord, distributeur au nord-est.
    const truckAt = { id: "truck" as const, x: -7, z: south - PLAZA * 0.62 };
    const kakiAt = { id: "kakigori" as const, x: 9, z: south - 9 };
    const yataiAt = { id: "yatai" as const, x: -8, z: north + 10 };
    stallsAt = [truckAt, kakiAt, yataiAt];
    vendingAt = { x: 8, z: north + 7 };

    // Place sud : food truck, stand de kakigōri, terrasse, cerisiers, lanternes.
    place(truck, truckAt.x - 3, truckAt.z, 3.4, Math.PI / 2);
    place(kakigori, kakiAt.x + 2.6, kakiAt.z, 2.8, -Math.PI / 2);
    place(yatai, yataiAt.x - 2.8, yataiAt.z, 2.8, Math.PI / 2);
    place(vending, vendingAt.x + 1.1, vendingAt.z, 1.9, -Math.PI / 2);
    const bits = restaurant?.scene;
    const bit = (name: string, x: number, z: number, h: number, rot = 0) => {
      const node = bits?.children.find((c) => c.name === name);
      if (!node) return;
      place({ scene: node } as GLTF, x, z, h, rot);
    };
    for (const [x, z] of [[2, south - 14], [6, south - 19], [0, south - 20]] as const) {
      bit("table_round_A_decorated", x, z, 0.85);
      bit("chair_A", x + 1, z, 0.95, -Math.PI / 2);
      bit("chair_A", x - 1, z, 0.95, Math.PI / 2);
    }
    bit("crate_carrots", truckAt.x - 6.5, truckAt.z + 2.5, 0.7);
    bit("crate_tomatoes", truckAt.x - 6.5, truckAt.z + 3.6, 0.7);
    bit("menu", truckAt.x + 1.5, truckAt.z + 2.2, 1.2, Math.PI / 4);
    const rand = (() => {
      let k = 77;
      return () => (k = (k * 16807) % 2147483647) / 2147483647;
    })();
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      place(sakura, Math.cos(a) * (PLAZA * 0.62), south - PLAZA * 0.55 + Math.sin(a) * (PLAZA * 0.42), 6 + rand() * 2.5, rand() * 6);
      place(sakura, Math.cos(a) * (PLAZA * 0.62), north + PLAZA * 0.55 + Math.sin(a) * (PLAZA * 0.42), 6 + rand() * 2.5, rand() * 6);
    }
    for (const side of [-1, 1]) {
      place(stoneLantern, side * 4.5, south - 3, 1.6);
      place(stoneLantern, side * 4.5, north + 3, 1.6);
      place(paperLantern, side * 6, south - 6, 1.3);
      place(pole, side * 9, north + 10, 8);
      place(pole, side * 9, south - 22, 8);
    }

    // Place nord : fleuriste et lanternes de papier.
    place(flower, 0, north + PLAZA * 0.75, 6, Math.PI);
    for (const x of [-3, 3]) place(paperLantern, x, north + 6, 1.3);

    // Grille praticable calculée sur le décor statique, avant d'ajouter personnages et friandises.
    world.updateMatrixWorld(true);
    const area = { minX: -34, maxX: 34, minZ: south - PLAZA - 6, maxZ: north + PLAZA + 6, cell: 0.5 };
    grid = buildWalkGrid(renderer, scene, area, spawn);

    // Emplacements des friandises : cases praticables bien réparties (au moins 5 m d'écart).
    const pick = rand;
    spots = [];
    for (let k = 0; k < 4000 && spots.length < 24; k++) {
      const p = randomWalkable(pick);
      if ([...stallsAt, vendingAt].some((st) => Math.hypot(p.x - st.x, p.y - st.z) < 4.5)) continue;
      if (spots.some((o) => Math.hypot(o.x - p.x, o.z - p.y) < 5)) continue;
      spots.push({ x: p.x, z: p.y });
    }
    if (strawberry) treatModels.strawberry = strawberry;
    if (avocado) treatModels.avocado = avocado;
    const ramen = bits?.children.find((c) => c.name === "stew_bowl");
    if (ramen) treatModels.ramen = { scene: ramen } as GLTF;
    if (takoyaki) treatModels.takoyaki = takoyaki;

    newTown();
    if (!town) return;
    const ringGeo = keep(new THREE.RingGeometry(0.55, 0.7, 32).rotateX(-Math.PI / 2));
    const ringMat = keep(new THREE.MeshBasicMaterial({ color: "#ff8fc7", transparent: true, opacity: 0.8 }));
    for (const item of town.items) {
      const model = treatModels[item.treat];
      const holder = new THREE.Group();
      if (model) place(model, 0, 0, item.treat === "ramen" ? 0.55 : item.treat === "takoyaki" ? 0.45 : 0.75, 0, holder);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = -0.55;
      holder.add(ring);
      holder.position.set(item.x, item.y + 0.7, item.z);
      scene.add(holder);
      itemMeshes.push(holder);
    }
    const markerGeo = keep(new THREE.RingGeometry(2.4, 3, 48).rotateX(-Math.PI / 2));
    for (const st of stallsAt) {
      const marker = new THREE.Mesh(markerGeo, keep(new THREE.MeshBasicMaterial({ color: STALL_COLORS[st.id], transparent: true, opacity: 0.75 })));
      marker.position.set(st.x, 0.04, st.z);
      scene.add(marker);
      markers.push(marker);
      const canvas = document.createElement("canvas");
      canvas.width = 320;
      canvas.height = 140;
      const map = keep(new THREE.CanvasTexture(canvas));
      map.colorSpace = THREE.SRGBColorSpace;
      const sprite = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map, depthTest: false, fog: false })));
      sprite.scale.set(3.2, 1.4, 1);
      sprite.position.set(st.x, 4.6, st.z);
      sprite.renderOrder = 10;
      scene.add(sprite);
      signs.push({ sprite, canvas, key: "" });
    }
    const boostRing = new THREE.Mesh(keep(new THREE.RingGeometry(1.3, 1.7, 40).rotateX(-Math.PI / 2)), keep(new THREE.MeshBasicMaterial({ color: "#9be564", transparent: true, opacity: 0.8 })));
    boostRing.position.set(vendingAt.x, 0.04, vendingAt.z);
    scene.add(boostRing);
    markers.push(boostRing);

    const me = character(pack, 0);
    if (me) {
      me.root.position.set(spawn.x, 0, spawn.z);
      scene.add(me.root);
      player = me;
    }
    for (let i = 1; i <= (lowPower ? 3 : 6); i++) {
      const folk = character(pack, i);
      if (!folk) continue;
      const p = randomWalkable(rand);
      folk.root.position.set(p.x, 0, p.y);
      scene.add(folk.root);
      townsfolk.push({ ...folk, target: randomWalkable(rand), wait: rand() * 3 });
    }
    camPos.set(spawn.x, 12, spawn.z - 13);
    announce("Bienvenue à Kawaii Town !", "Les stands ouvrent : servez-les avant que leur patience ne s'épuise.");
    emit("playing");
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

  let raf = 0;
  let last = performance.now();
  let acc = 0;
  let time = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (paused || !town || !player) return;
    time += dt;
    acc += dt;
    while (acc >= STEP) {
      town.step(town.finished ? IDLE : sample());
      acc -= STEP;
      for (const e of town.takeEvents()) {
        if (e.type === "pickup") {
          audio.pickup();
          announce("", `${TREAT_NAMES[e.treat]} ramassée.`);
        } else if (e.type === "full") audio.full();
        else if (e.type === "delivered") {
          audio.deliver();
          play(player, "emote-yes");
          const combo = e.multiplier > 1 ? ` Combo ×${e.multiplier}.` : "";
          announce(`+${e.points}`, `${STALL_NAMES[e.stall]} servi : ${e.points} points, dont ${e.tip} de pourboire.${combo}`);
        } else if (e.type === "expired") {
          audio.full();
          announce("Trop tard…", `${STALL_NAMES[e.stall]} : commande perdue, le combo retombe.`);
        } else if (e.type === "order") announce("", `${STALL_NAMES[e.stall]} commande ${describe(e.order)}.`);
        else if (e.type === "boost") {
          audio.pickup();
          announce("Turbo !", "Boisson fraîche : vitesse augmentée pendant 6 secondes.");
        } else if (e.type === "end") audio.end();
      }
    }

    const p = town.player;
    player.root.position.set(p.x, p.y, p.z);
    player.root.rotation.y = p.heading;
    if (player.current !== "emote-yes" || player.actions["emote-yes"]?.isRunning() === false)
      play(player, p.speed > 5 ? "sprint" : p.speed > 0.3 ? "walk" : "idle");
    player.mixer.update(dt);

    for (const f of townsfolk) {
      const pos = new THREE.Vector2(f.root.position.x, f.root.position.z);
      if (f.wait > 0) {
        f.wait -= dt;
        play(f, "idle");
      } else {
        const d = f.target.clone().sub(pos);
        if (d.length() < 0.4) {
          f.wait = 2 + Math.random() * 4;
          f.target = randomWalkable(Math.random);
        } else {
          const step = d.normalize().multiplyScalar(dt * 1.6);
          const nx = pos.x + step.x;
          const nz = pos.y + step.y;
          if (grid && walkable(grid, nx, nz)) {
            f.root.position.x = nx;
            f.root.position.z = nz;
            f.root.rotation.y = Math.atan2(step.x, step.y);
            play(f, "walk");
          } else f.target = randomWalkable(Math.random);
        }
      }
      f.mixer.update(dt);
    }

    town.items.forEach((item, i) => {
      const mesh = itemMeshes[i]!;
      mesh.visible = item.readyTick <= town!.tick;
      mesh.position.y = item.y + 0.7 + (opts.reducedMotion ? 0 : Math.sin(time * 2.5 + i) * 0.12);
      if (!opts.reducedMotion) mesh.rotation.y = time * 1.5 + i;
    });
    markers.forEach((m, i) => {
      const st = town!.stalls[i];
      const on = st ? !!st.order : town!.tick >= town!.boostReadyTick;
      m.visible = on;
      (m.material as THREE.MeshBasicMaterial).opacity = opts.reducedMotion ? 0.75 : 0.5 + 0.3 * Math.sin(time * 4);
    });
    town.stalls.forEach((_, i) => drawSign(i));

    // Caméra trois-quarts derrière le joueur, orientation fixe vers +z.
    const portrait = camera.aspect < 1;
    const want = new THREE.Vector3(p.x, p.y + (portrait ? 14 : 11), p.z - (portrait ? 14 : 12));
    camPos.lerp(want, 1 - Math.exp(-dt * 5));
    camLook.lerp(new THREE.Vector3(p.x, p.y + 1, p.z + 2), 1 - Math.exp(-dt * 6));
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    sun.position.set(p.x + 25, 45, p.z - 15);
    sun.target.position.set(p.x, 0, p.z);
    sky.position.copy(camera.position);
    skyMat.uniforms.uTime!.value = time;
    renderer.render(scene, camera);

    emit(town.finished ? "finished" : "playing");
    if (town.finished && !resultSent) {
      resultSent = true;
      opts.sdk.analytics.track({ type: "game_finished", game: "kawaii-town", track: "ville", durationMs: 180_000 });
      opts.onResult({ score: town.score, delivered: town.delivered, missed: town.missed });
    }
  };

  emit("loading");
  void build();

  return {
    restart() {
      newTown();
      for (const sign of signs) sign.key = "";
      if (town) announce("C'est reparti !", "Les stands rouvrent.");
      keys.clear();
    },
    setPaused(p) {
      paused = p;
      if (!p) last = performance.now();
    },
    setMuted(m) {
      audio.muted = m;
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
