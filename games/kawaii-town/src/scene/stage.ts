import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { AREA, buildCity, type City, type CityModels } from "./city";
import { batchStatic } from "./batch";
import { buildWalkGrid } from "./walkgrid";
import { walkable, type WalkGrid } from "../sim";

export const CHARACTER_COUNT = 12;

export function hasWebGL2(): boolean {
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

export interface SkyKey {
  /** Position de la clé : avancée de journée (matsuri) ou heure (exploration). */
  p: number;
  top: string;
  horizon: string;
  sun: string;
  sunI: number;
  hemi: number;
  night: number;
  /** Lanternes allumées, de 0 à 1. */
  lamps: number;
  /** Hauteur du soleil, de 0 (horizon) à 1. */
  elevation: number;
}

/** Sons synthétisés : rien à télécharger. */
export function createAudio() {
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
  let rainGain: GainNode | null = null;
  /** Bruit filtré en boucle : la pluie, sans fichier audio. */
  const rainNode = (c: AudioContext) => {
    const buffer = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 1400;
    const g = c.createGain();
    g.gain.value = 0;
    src.connect(filter).connect(g).connect(c.destination);
    src.start();
    return g;
  };
  return {
    set muted(m: boolean) {
      muted = m;
      if (m && rainGain) rainGain.gain.value = 0;
    },
    /** À appeler sur un geste du joueur : les navigateurs bloquent le son avant. */
    unlock: () => void (ctx ??= new AudioContext()),
    rain(level: number) {
      if (!ctx || (muted && !rainGain)) return;
      if (level <= 0.01 && !rainGain) return;
      rainGain ??= rainNode(ctx);
      rainGain.gain.setTargetAtTime(muted ? 0 : level * 0.06, ctx.currentTime, 0.5);
    },
    pickup: () => [880, 1320].forEach((f, i) => tone(f, i * 0.07, 0.18)),
    full: () => tone(220, 0, 0.25, 0.06),
    deliver: () => [660, 880, 1100, 1320].forEach((f, i) => tone(f, i * 0.09, 0.3)),
    stamp: () => [523, 784, 1047, 1568].forEach((f, i) => tone(f, i * 0.08, 0.4, 0.07, "sine")),
    star: () => [784, 988, 1175, 1568, 1976].forEach((f, i) => tone(f, i * 0.1, 0.6, 0.07, "sine")),
    talk: () => [740, 988].forEach((f, i) => tone(f, i * 0.06, 0.12, 0.05, "sine")),
    jump: () => tone(520, 0, 0.12, 0.04, "sine"),
    meow: () => [1100, 900].forEach((f, i) => tone(f, i * 0.12, 0.2, 0.05, "sine")),
    coin: () => [1568, 2093].forEach((f, i) => tone(f, i * 0.05, 0.15, 0.05, "square")),
    boom: () => tone(70 + Math.random() * 40, 0, 0.6, 0.12, "sawtooth"),
    splash: () => tone(160, 0, 0.25, 0.05, "sine"),
    bite: () => [440, 440, 660].forEach((f, i) => tone(f, i * 0.09, 0.08, 0.07, "square")),
    end: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.16, 0.5)),
    dispose: () => void ctx?.close(),
  };
}

/** Vrai si WebGL tourne sur un rendu logiciel (SwiftShader, llvmpipe…). */
function softwareRenderer(): boolean {
  const gl = document.createElement("canvas").getContext("webgl2");
  if (!gl) return false;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
}

export type Actor = { root: THREE.Object3D; mixer: THREE.AnimationMixer; actions: Record<string, THREE.AnimationAction>; current: string };

export function playClip(who: Actor, name: string, fade = 0.2) {
  if (who.current === name || !who.actions[name]) return;
  who.actions[who.current]?.fadeOut(fade);
  who.actions[name]!.reset().fadeIn(fade).play();
  who.current = name;
}

export type Quality = "low" | "medium" | "high";

const CITY_PATHS = {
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
  maple: "vegetation/kawaii_maple_tree.glb",
  pole: "props/japanese_electric_pole.glb",
  flower: "props/japanese_flower_store.glb",
  truck: "props/kawaii_food_truck.glb",
  yatai: "props/kawaii_yatai.glb",
  kakigori: "props/kawaii_kakigori_stall.glb",
  vending: "props/kawaii_vending_machine.glb",
  restaurantBits: "props/kaykit_restaurant_bits.glb",
} satisfies Record<keyof CityModels, string>;

/**
 * Socle commun aux deux modes : rendu, ciel, lumières, chargement de la ville et des personnages, grille praticable.
 * Chaque mode ajoute ses objets dans `dynamic`, pilote la caméra et appelle `render` à chaque image.
 */
export function createStage(container: HTMLElement, opts: { assetBase: string; extra: string[]; wind: boolean; onProgress(loaded: number): void }) {
  const software = softwareRenderer();
  // Rendu logiciel (GPU absent ou bloqué) : chaque triangle coûte du CPU, on passe en mode économie.
  const lowPower = matchMedia("(pointer: coarse)").matches || Math.min(screen.width, screen.height) < 700 || software;
  const renderer = new THREE.WebGLRenderer({ antialias: !lowPower, powerPreference: "high-performance" });
  renderer.setPixelRatio(software ? 1 : Math.min(devicePixelRatio, lowPower ? 1.5 : 2));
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
  const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(200, 32, 16)), skyMat);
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

  let city: City | null = null;
  let grid: WalkGrid | null = null;
  let pack: GLTF | null = null;
  let models: CityModels | null = null;
  let extras: (GLTF | null)[] = [];
  let batched = { before: 0, after: 0 };

  const load = async () => {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    let done = 0;
    const total = Object.keys(CITY_PATHS).length + opts.extra.length + 1;
    const get = (path: string) =>
      loader
        .loadAsync(`${opts.assetBase}/${path}`)
        .catch(() => null)
        .finally(() => opts.onProgress(++done / total));
    const entries = await Promise.all(Object.entries(CITY_PATHS).map(async ([k, p]) => [k, await get(p)] as const));
    const loadedExtras = await Promise.all(["characters/kawaii_mini_characters.glb", ...opts.extra].map(get));
    pack = loadedExtras[0] ?? null;
    extras = loadedExtras.slice(1);
    models = Object.fromEntries(entries) as CityModels;
    if (!models.street || !pack) return false;
    city = buildCity(world, models, lowPower, keep);
    world.updateMatrixWorld(true);
    grid = buildWalkGrid(renderer, scene, AREA, city.spawn);
    if (opts.wind) for (const m of city.wind) addWind(m);
    batched = batchStatic(world, keep);
    return true;
  };

  /** Vent : la cime des arbres oscille, d'autant plus que le sommet est haut (le tronc reste fixe). */
  const windTime = { value: 0 };
  const addWind = (m: THREE.Material) => {
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uWind = windTime;
      shader.vertexShader = `uniform float uWind;\n${shader.vertexShader}`.replace(
        "#include <project_vertex>",
        `vec4 lPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
        lPos = instanceMatrix * lPos;
        #endif
        vec4 wPos = modelMatrix * lPos;
        float sway = max(0.0, wPos.y - 1.2);
        wPos.x += sin(uWind * 1.3 + wPos.z * 0.15 + wPos.y * 0.2) * sway * 0.03;
        wPos.z += cos(uWind * 1.1 + wPos.x * 0.15) * sway * 0.02;
        vec4 mvPosition = viewMatrix * wPos;
        gl_Position = projectionMatrix * mvPosition;`,
      );
    };
    m.customProgramCacheKey = () => "wind";
    m.needsUpdate = true;
  };

  let clips: THREE.AnimationClip[] | null = null;
  const rigClips = (gltf: GLTF) =>
    (clips ??= [...new Map(gltf.animations.map((c) => [c.name, c])).values()].map((c) => {
      const copy = c.clone();
      for (const t of copy.tracks) t.name = t.name.replace(/_\d+\./, ".");
      return copy;
    }));

  /** Personnage animé du pack Mini Characters (index 0 à CHARACTER_COUNT − 1), 1,7 m. */
  const makeActor = (index: number, height = 1.7): Actor | null => {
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
    root.scale.setScalar(height / (box.max.y - box.min.y || 1));
    const mixer = new THREE.AnimationMixer(root);
    const actions: Record<string, THREE.AnimationAction> = {};
    for (const clip of rigClips(pack)) actions[clip.name] = mixer.clipAction(clip);
    actions.idle?.play();
    dynamic.add(root);
    return { root, mixer, actions, current: "idle" };
  };

  const groundY = (x: number, z: number) => {
    if (!grid) return 0;
    const c = Math.floor((x - grid.minX) / grid.cell);
    const r = Math.floor((z - grid.minZ) / grid.cell);
    return c >= 0 && r >= 0 && c < grid.cols && r < grid.rows ? grid.height[r * grid.cols + c]! : 0;
  };
  const randomWalkable = (rand: () => number, around?: { x: number; z: number }, radius = 14) => {
    for (let k = 0; k < 400 && grid; k++) {
      const x = around ? around.x + (rand() * 2 - 1) * radius : grid.minX + rand() * grid.cols * grid.cell;
      const z = around ? around.z + (rand() * 2 - 1) * radius : grid.minZ + rand() * grid.rows * grid.cell;
      if (walkable(grid, x, z)) return new THREE.Vector2(x, z);
    }
    return new THREE.Vector2(around?.x ?? 0, around?.z ?? 0);
  };

  /** Ramène un modèle à une hauteur donnée, posé au sol et centré, dans un groupe neutre réutilisable. */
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

  /** Ciel, soleil et lanternes interpolés entre deux clés encadrant p. */
  const tmp = new THREE.Color();
  let elevation = 1;
  const grey = new THREE.Color();
  /** `overcast` de 0 à 1 : ciel gris, soleil voilé, brouillard plus proche. */
  const applySky = (keys: readonly SkyKey[], p: number, overcast = 0) => {
    let i = 0;
    while (i < keys.length - 2 && p > keys[i + 1]!.p) i++;
    const a = keys[i]!;
    const b = keys[i + 1]!;
    const t = THREE.MathUtils.clamp((p - a.p) / (b.p - a.p || 1), 0, 1);
    const mix = (x: string, y: string, out: THREE.Color) => out.set(x).lerp(tmp.set(y), t);
    mix(a.top, b.top, skyMat.uniforms.uTop!.value);
    mix(a.horizon, b.horizon, skyMat.uniforms.uHorizon!.value);
    skyMat.uniforms.uNight!.value = THREE.MathUtils.lerp(a.night, b.night, t);
    mix(a.sun, b.sun, sun.color);
    sun.intensity = THREE.MathUtils.lerp(a.sunI, b.sunI, t);
    hemi.intensity = THREE.MathUtils.lerp(a.hemi, b.hemi, t);
    fog.color.copy(skyMat.uniforms.uHorizon!.value);
    elevation = THREE.MathUtils.lerp(a.elevation, b.elevation, t);
    const lamps = THREE.MathUtils.lerp(a.lamps, b.lamps, t);
    for (const m of city?.glow ?? []) m.emissiveIntensity = lamps * 2.2;
    if (overcast > 0) {
      for (const c of [skyMat.uniforms.uTop!.value as THREE.Color, skyMat.uniforms.uHorizon!.value as THREE.Color]) {
        const l = c.getHSL({ h: 0, s: 0, l: 0 }).l;
        c.lerp(grey.setRGB(l, l, l * 1.04), overcast * 0.8);
      }
      fog.color.copy(skyMat.uniforms.uHorizon!.value);
      sun.intensity *= 1 - overcast * 0.85;
      hemi.intensity *= 1 - overcast * 0.2;
    }
    sun.shadow.intensity = 1 - overcast * 0.8;
    fog.near = 90 - overcast * 50;
    fog.far = 230 - overcast * 90;
  };

  let quality: Quality = lowPower ? "low" : "high";
  const setQuality = (q: Quality) => {
    quality = q;
    renderer.setPixelRatio(Math.min(devicePixelRatio, q === "low" ? 1 : q === "medium" ? 1.5 : 2));
    const shadows = q !== "low";
    if (renderer.shadowMap.enabled !== shadows) {
      renderer.shadowMap.enabled = shadows;
      sun.castShadow = shadows;
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) for (const m of [o.material].flat()) (m as THREE.Material).needsUpdate = true;
      });
    }
    const size = q === "high" ? 2048 : 1024;
    if (sun.shadow.mapSize.x !== size) {
      sun.shadow.mapSize.set(size, size);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    resize();
  };

  /** Rendu d'une image : ombres centrées sur `focus`, sur un carré de `span` mètres. */
  const render = (focus: THREE.Vector3, time: number, span = 32, mapView = false) => {
    scene.fog = mapView ? null : fog;
    // Au-delà de la fin du brouillard, rien n'est visible : inutile de l'envoyer au GPU.
    const far = mapView ? 700 : fog.far + 10;
    if (camera.far !== far) {
      camera.far = far;
      camera.updateProjectionMatrix();
    }
    if (sun.shadow.camera.right !== span) {
      Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, far: span > 60 ? 400 : 160 });
      sun.shadow.camera.updateProjectionMatrix();
    }
    const k = span > 60 ? 3 : 1;
    sun.position.set(focus.x + 30 * k, (20 + elevation * 30) * k, focus.z - 18 * k);
    sun.target.position.copy(focus);
    sky.position.copy(camera.position);
    skyMat.uniforms.uTime!.value = time;
    windTime.value = time;
    // Vue carte : la ville entière à l'écran. Ombres calculées une seule fois et 10 images/s suffisent, la scène bouge peu.
    renderer.shadowMap.autoUpdate = !mapView;
    if (mapView && !mapRendered) renderer.shadowMap.needsUpdate = true;
    if (!mapView || !mapRendered || time - mapRenderedAt > 0.1) {
      renderer.render(scene, camera);
      mapRenderedAt = time;
      frames++;
    }
    mapRendered = mapView;
  };
  let mapRendered = false;
  let mapRenderedAt = 0;
  let frames = 0;

  const dispose = () => {
    ro.disconnect();
    scene.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.Line) {
        o.geometry.dispose();
        for (const m of [o.material].flat()) (m as THREE.Material).dispose();
      }
    });
    for (const d of disposables) d.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };

  return {
    lowPower,
    renderer,
    scene,
    camera,
    dynamic,
    keep,
    load,
    get city() {
      return city;
    },
    get grid() {
      return grid;
    },
    get models() {
      return models;
    },
    get extras() {
      return extras;
    },
    get quality() {
      return quality;
    },
    get batched() {
      return batched;
    },
    get frames() {
      return frames;
    },
    makeActor,
    groundY,
    randomWalkable,
    normalized,
    applySky,
    setQuality,
    render,
    dispose,
  };
}

export type Stage = ReturnType<typeof createStage>;
