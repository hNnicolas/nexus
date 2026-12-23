import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import type { NexusGameSDK } from "@nexus/game-sdk";
import { AREA } from "./scene/city";
import { createMinimap, type MinimapMarker } from "./scene/minimap";
import { createOrbit } from "./scene/orbit";
import { createPetals } from "./scene/petals";
import { createPrecipitation } from "./scene/precip";
import { createAudio, createStage, hasWebGL2, playClip, type Actor, type Quality, type SkyKey } from "./scene/stage";
import { cellOf } from "./sim";
import { createBody, speedOf, stepBody, type Body } from "./world/controller";
import { CAST_SECONDS, fishInZone, startFishing, stepFishing, zoneSize, type Fishing, type FishingPhase } from "./world/fishing";
import { CROPS, CROP_IDS, cropForSeed, growPlots, harvestPlot, plantPlot, plotStage, waterAll, waterPlot, WATER_HOURS, type Plot } from "./world/garden";
import { ITEMS, type ItemId } from "./world/items";
import { NPCS, NPC_IDS, npcLines, scheduleSpot } from "./world/npcs";
import { nearestWalkable } from "./world/pathfind";
import { ENERGY_MAX, addItem, buy, buyCharacter, newProgress, removeItem, sell, useItem, type Progress } from "./world/progress";
import { QUESTS, QUEST_IDS, activeObjective, currentStep, questEvent, stepText, type NpcId, type QuestId, type QuestNotice } from "./world/quests";
import { createWalker, stepWalker, walkTo, type Walker } from "./world/walker";
import { SEASON_DAYS, SEASON_INFO, seasonOf, weatherAt, weatherTargets, type Season, type Weather } from "./world/weather";

const DT = 1 / 60;
/** Une heure de jeu dure 45 secondes : une journée complète en 18 minutes. */
const HOUR_SECONDS = 45;
const RUN_DRAIN = 6;
const ENERGY_REGEN = 1.5;
const TALK_RADIUS = 3.2;
const PICK_RADIUS = 1.2;
const AUTOSAVE_SECONDS = 30;
const MOCHI_HOME = { x: 70, z: 10 };
const FOX_HOME = { x: -12, z: 100 };
const FOX_DEN = { x: -34, z: 112 };
/** Étang du sanctuaire (même rectangle que dans city.ts) et potager au milieu du jardin de la vieille ville. */
const POND = { x: 0, z: 76, hw: 15, hd: 6, y: 0.03 };
const POND_SHORE = { x: 0, z: 68.5 };
const FISH_RADIUS = 2.6;
const GARDEN = { x: 64, z: 32 };
const PLOT_SPOTS = [-2.4, 0, 2.4].flatMap((dx) => [-1.1, 1.1].map((dz) => ({ x: GARDEN.x + dx, z: GARDEN.z + dz })));
const PLOT_RADIUS = 1.6;
const SNOW = new THREE.Color("#f4f6fb");

/** Ciel sur 24 heures : nuit, aube, matin, midi, heure dorée, coucher, crépuscule. */
const SKY_24H: SkyKey[] = [
  { p: 0, top: "#141838", horizon: "#3a3466", sun: "#8fa6ff", sunI: 0.35, hemi: 0.45, night: 1, lamps: 1, elevation: 0.1 },
  { p: 5, top: "#1d2250", horizon: "#5a4a7a", sun: "#9fb0ff", sunI: 0.4, hemi: 0.5, night: 0.9, lamps: 1, elevation: 0.1 },
  { p: 6.5, top: "#7f9de0", horizon: "#ffb8a8", sun: "#ffb88a", sunI: 1.4, hemi: 1, night: 0.2, lamps: 0.4, elevation: 0.15 },
  { p: 9, top: "#8fc8ff", horizon: "#ffe1ea", sun: "#fff1dc", sunI: 2.4, hemi: 1.5, night: 0, lamps: 0, elevation: 0.7 },
  { p: 13, top: "#6fb7ff", horizon: "#fff0f4", sun: "#fff6e8", sunI: 2.8, hemi: 1.6, night: 0, lamps: 0, elevation: 1 },
  { p: 17, top: "#7a9cf0", horizon: "#ffc28f", sun: "#ffb46b", sunI: 2.1, hemi: 1.2, night: 0.05, lamps: 0.1, elevation: 0.4 },
  { p: 19, top: "#3c3f86", horizon: "#ff8a7a", sun: "#ff8a5c", sunI: 0.9, hemi: 0.7, night: 0.6, lamps: 1, elevation: 0.1 },
  { p: 21, top: "#1a1d46", horizon: "#4b3c70", sun: "#8fa6ff", sunI: 0.4, hemi: 0.5, night: 1, lamps: 1, elevation: 0.1 },
  { p: 24, top: "#141838", horizon: "#3a3466", sun: "#8fa6ff", sunI: 0.35, hemi: 0.45, night: 1, lamps: 1, elevation: 0.1 },
];

const DIRECTIONS = ["au nord", "au nord-est", "à l'est", "au sud-est", "au sud", "au sud-ouest", "à l'ouest", "au nord-ouest"];
const direction = (from: { x: number; z: number }, to: { x: number; z: number }) =>
  DIRECTIONS[(Math.round(Math.atan2(-(to.x - from.x), to.z - from.z) / (Math.PI / 4)) + 8) % 8]!;

export const clockText = (hour: number) => {
  const m = Math.floor((hour * 60) / 10) * 10;
  return `${Math.floor(m / 60) % 24} h ${String(m % 60).padStart(2, "0")}`;
};

export type ExplorePhase = "loading" | "ready" | "playing";
export type Interaction =
  | { kind: "npc"; npc: NpcId }
  | { kind: "cat" }
  | { kind: "fox" }
  | { kind: "dog" }
  | { kind: "vending" }
  | { kind: "fish" }
  | { kind: "plot"; index: number };

/** Jauge de ferrage, mise à jour à chaque image pendant le combat avec le poisson. */
export interface FishingGauge {
  fish: number;
  zone: number;
  size: number;
  progress: number;
  inZone: boolean;
}

export interface ExploreDialogue {
  id: number;
  npc: NpcId;
  name: string;
  role: string;
  lines: string[];
  shop: boolean;
}

export interface ExploreStats {
  fps: number;
  frameMs: number;
  updateMs: number;
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  /** Maillages du décor avant et après regroupement. */
  batch: { before: number; after: number };
}

export interface ExploreState {
  phase: ExplorePhase;
  loaded: number;
  clock: string;
  day: number;
  night: boolean;
  season: Season;
  weather: Weather;
  yen: number;
  energy: number;
  boostSeconds: number;
  inventory: Partial<Record<ItemId, number>>;
  quests: { id: QuestId; title: string; description: string; status: string; step: string | null }[];
  objective: { title: string; text: string; distance: number | null; direction: string | null } | null;
  prompt: string | null;
  dialogue: ExploreDialogue | null;
  mapView: boolean;
  catFollows: boolean;
  unlocked: number[];
  character: number;
  notices: { id: number; text: string; kind: QuestNotice["kind"] | "info" }[];
  stats: ExploreStats | null;
  quality: Quality;
  /** Partie de pêche en cours. */
  fishing: FishingPhase | null;
}

export interface ExploreOptions {
  sdk: NexusGameSDK;
  assetBase: string;
  reducedMotion: boolean;
  progress: Progress;
  /** Meilleur nombre d'étoiles au défi Matsuri (mission « Aider le restaurateur »). */
  matsuriStars: number;
  minimap?: HTMLCanvasElement | null;
  onState(state: ExploreState): void;
  onError(error: "webgl" | "assets"): void;
  onSave(progress: Progress): void;
  onGauge?(gauge: FishingGauge | null): void;
}

export interface ExploreHandle {
  start(): void;
  setPaused(paused: boolean): void;
  setMuted(muted: boolean): void;
  setMapView(on: boolean): void;
  setTouch(stick: { x: number; y: number }, run: boolean): void;
  setDebug(on: boolean): void;
  setQuality(q: Quality): void;
  /** Pêche facile : zone plus large, poissons plus lents, touche plus longue. */
  setFishingAssist(on: boolean): void;
  /** Bouton tactile « Ferrer / Mouliner » : enfoncé ou relâché. */
  reel(hold: boolean): void;
  stopFishing(): void;
  jump(): void;
  interact(): void;
  closeDialogue(): void;
  use(item: ItemId): void;
  drop(item: ItemId): void;
  buy(item: ItemId): void;
  sell(item: ItemId): void;
  buyCharacter(index: number): void;
  setCharacter(index: number): void;
  save(): void;
  /** Efface la progression et repart de la place de la gare. */
  reset(): void;
  dispose(): void;
}

type Animal = { actor: Actor; walker: Walker; kind: string; wait: number; home: { x: number; z: number } };
type Pickup = { id: string; item: ItemId | "coin"; x: number; z: number; y: number; mesh: THREE.Object3D };

export function mountExplore(container: HTMLElement, opts: ExploreOptions): ExploreHandle | null {
  if (!hasWebGL2()) {
    opts.onError("webgl");
    return null;
  }
  const p = opts.progress;
  let loaded = 0;
  const stage = createStage(container, {
    assetBase: opts.assetBase,
    extra: [
      "characters/kawaii_cube_pets.glb",
      "items/kawaii_strawberry.glb",
      "../mini-golf-world/props/kenney_nature_kit.glb",
      "../mini-golf-world/props/painted_wooden_bench.glb",
      "props/kawaii_garden_kit.glb",
    ],
    wind: !opts.reducedMotion,
    onProgress: (v) => {
      loaded = v;
      emit(true);
    },
  });
  const { scene, camera, dynamic, keep, lowPower, renderer } = stage;
  const audio = createAudio();
  const orbit = createOrbit(camera, container);
  const petals = createPetals(scene, opts.reducedMotion ? 0 : lowPower ? 160 : 420);
  const precip = createPrecipitation(scene, opts.reducedMotion ? 0 : lowPower ? 500 : 1400);
  /** Météo lissée : nuages, pluie, neige qui tombe, neige au sol. */
  const sky = { overcast: 0, rain: 0, snow: 0, cover: 0, sound: 0 };
  let weather: Weather | null = null;
  let groundBase: THREE.Color[] | null = null;
  let petalStyle = "";

  let phase: ExplorePhase = "loading";
  let disposed = false;
  let paused = false;
  let mapView = false;
  let debug = false;
  let body: Body | null = null;
  let player: Actor | null = null;
  const npcs = new Map<NpcId, { actor: Actor; walker: Walker; visible: boolean; talkUntil: number }>();
  const animals: Animal[] = [];
  let cat: Animal | null = null;
  let fox: Animal | null = null;
  let dog: Animal | null = null;
  let foxGuiding = false;
  const pickups: Pickup[] = [];
  let omamori: THREE.Object3D | null = null;
  let arrow: THREE.Mesh | null = null;
  let minimap: ReturnType<typeof createMinimap> | null = null;
  let dialogue: ExploreDialogue | null = null;
  let dialogueId = 0;
  let boostUntil = 0;
  let time = 0;
  let saveTimer = 0;
  let stats: ExploreStats | null = null;
  let exhaustedWarned = false;
  let fishing: Fishing | null = null;
  let fishingAssist = false;
  let reelPressed = false;
  let touchReel = false;
  let bobber: THREE.Object3D | null = null;
  let line: THREE.Line | null = null;
  const bobberAt = new THREE.Vector3();
  const castFrom = new THREE.Vector3();
  const koi: { mesh: THREE.Object3D; rx: number; rz: number; speed: number; phase: number }[] = [];
  const plotViews: { group: THREE.Group; dirt: THREE.MeshStandardMaterial | null; key: string }[] = [];
  type Model = THREE.Object3D | undefined;
  let garden: { sprout: Model; leaves: Model; crops: Record<string, Model> } | null = null;

  // Entrées clavier : déplacement, course, saut, interaction, caméra (U / O pour tourner, C pour recentrer).
  const keys = new Set<string>();
  let jumpQueued = false;
  const onKeyDown = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
    if (e.repeat) return;
    keys.add(k);
    if (phase !== "playing" || dialogue) return;
    if (fishing) {
      if (k === "e") reelPressed = true;
      else if (["arrowup", "arrowdown", "arrowleft", "arrowright", "w", "a", "s", "d", "z", "q", " "].includes(k)) stopFishing("Vous rangez la canne.");
      return;
    }
    if (k === " ") jumpQueued = true;
    else if (k === "e") interact();
    else if (k === "c" && body) orbit.recenter(body.heading);
  };
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
  const onBlur = () => keys.clear();
  container.addEventListener("keydown", onKeyDown);
  container.addEventListener("keyup", onKeyUp);
  container.addEventListener("blur", onBlur);
  let touch = { x: 0, y: 0 };
  let touchRun = false;
  const held = (...list: string[]) => list.some((k) => keys.has(k));

  const notices: ExploreState["notices"] = [];
  let noticeId = 0;
  const notify = (text: string, kind: ExploreState["notices"][number]["kind"] = "info") => {
    notices.push({ id: ++noticeId, text, kind });
    if (notices.length > 4) notices.shift();
  };
  const applyQuest = (e: Parameters<typeof questEvent>[1]) => {
    const out = questEvent(p, e);
    for (const n of out) notify(n.text, n.kind);
    if (out.some((n) => n.kind === "done")) audio.star();
    else if (out.length) audio.stamp();
    if (out.length) persist();
    return out;
  };
  const persist = () => {
    if (body) p.pos = { x: body.x, z: body.z };
    saveTimer = 0;
    opts.onSave(structuredClone(p));
  };

  /** Lieu à rejoindre pour la mission en cours, montré par la flèche au sol et la mini-carte. */
  const objectiveTarget = (): { x: number; z: number } | null => {
    for (const id of QUEST_IDS) {
      const step = currentStep(p, id);
      if (!step) continue;
      if (step.kind === "talk" || step.kind === "give" || step.kind === "bring") {
        if (step.kind === "bring" && !p.catFollows && cat) return cat.walker;
        if (step.kind === "give" && (p.inventory[step.item] ?? 0) < step.count) {
          if (CROP_IDS.some((c) => CROPS[c].item === step.item)) return GARDEN;
          if (ITEMS[step.item].category === "pêche") return POND_SHORE;
          const near = nearestPickup(step.item);
          if (near) return near;
        }
        const n = npcs.get(step.npc);
        return n ? n.walker : null;
      }
      if (step.kind === "collect") return step.item === "omamori" ? FOX_DEN : nearestPickup(step.item);
      if (step.kind === "find") return (step.target === "cat" ? cat : fox)?.walker ?? null;
      if (step.kind === "reach") return fox?.walker ?? FOX_DEN;
      return null;
    }
    for (const id of QUEST_IDS) if (p.quests[id]?.status === "available") return npcs.get(QUESTS[id].giver)?.walker ?? null;
    return null;
  };
  const nearestPickup = (item: ItemId) => {
    if (!body) return null;
    let best: Pickup | null = null;
    let bd = Infinity;
    for (const k of pickups) {
      if (k.item !== item || !k.mesh.visible) continue;
      const d = Math.hypot(k.x - body.x, k.z - body.z);
      if (d < bd) [best, bd] = [k, d];
    }
    return best;
  };

  /** Ce que la touche E ferait maintenant, avec son libellé. */
  const nearbyInteraction = (): { what: Interaction; label: string } | null => {
    if (!body) return null;
    const near = (o: { x: number; z: number }, r = TALK_RADIUS) => Math.hypot(o.x - body!.x, o.z - body!.z) < r;
    for (const id of NPC_IDS) {
      const n = npcs.get(id);
      if (n?.visible && near(n.walker)) return { what: { kind: "npc", npc: id }, label: `Parler à ${NPCS[id].name}` };
    }
    if (cat && near(cat.walker)) return { what: { kind: "cat" }, label: currentStep(p, "cat")?.kind === "find" ? "Appeler Mochi" : "Caresser Mochi" };
    if (fox && near(fox.walker, 3.2) && !foxGuiding) return { what: { kind: "fox" }, label: "Approcher le renard" };
    if (dog && near(dog.walker)) return { what: { kind: "dog" }, label: "Caresser le chien" };
    if (stage.city?.vending.some((v) => near(v, 2))) return { what: { kind: "vending" }, label: `Acheter une ramune (${ITEMS.ramune.price} ¥)` };
    const plot = nearestPlot(body);
    if (plot >= 0) return { what: { kind: "plot", index: plot }, label: plotLabel(p.plots[plot]!) };
    if (!fishing && pondDistance(body) < FISH_RADIUS) return { what: { kind: "fish" }, label: (p.inventory.rod ?? 0) > 0 ? "Pêcher dans l'étang" : "Étang aux carpes : il faut une canne à pêche" };
    return null;
  };

  const nearestPlot = (o: { x: number; z: number }, radius = PLOT_RADIUS, free = false) => {
    let best = -1;
    let bd = radius;
    PLOT_SPOTS.forEach((s, i) => {
      const d = Math.hypot(s.x - o.x, s.z - o.z);
      if (d < bd && (!free || !p.plots[i]!.crop)) [best, bd] = [i, d];
    });
    return best;
  };
  const pondDistance = (o: { x: number; z: number }) => Math.hypot(Math.max(0, Math.abs(o.x - POND.x) - POND.hw), Math.max(0, Math.abs(o.z - POND.z) - POND.hd));
  const firstSeed = () => CROP_IDS.find((c) => (p.inventory[CROPS[c].seed] ?? 0) > 0) ?? null;
  const cropName = (plot: Plot) => (plot.crop ? ITEMS[CROPS[plot.crop].item].name.toLowerCase() : "");
  const plotLabel = (plot: Plot) => {
    const stage = plotStage(plot);
    if (stage === "empty") {
      const seed = firstSeed();
      return seed ? `Planter : ${ITEMS[CROPS[seed].seed].name.toLowerCase()}` : "Parcelle libre : des graines s'achètent chez Momo";
    }
    if (stage === "ripe") return `Récolter : ${cropName(plot)}`;
    const pct = Math.floor((plot.growth / CROPS[plot.crop!].hours) * 100);
    return plot.water > WATER_HOURS / 2 ? `${ITEMS[CROPS[plot.crop!].item].name} : ${pct} %, terre humide` : `Arroser : ${cropName(plot)} (${pct} %)`;
  };

  const plant = (index: number, crop: (typeof CROP_IDS)[number]) => {
    const plot = p.plots[index]!;
    if (!removeItem(p, CROPS[crop].seed)) return;
    plantPlot(plot, crop);
    audio.pickup();
    notify(`${ITEMS[CROPS[crop].seed].name} plantées. N'oubliez pas d'arroser !`);
    persist();
  };

  const tendPlot = (index: number) => {
    const plot = p.plots[index]!;
    const stage = plotStage(plot);
    if (stage === "empty") {
      const seed = firstSeed();
      if (seed) plant(index, seed);
      else notify("Il vous faut des graines : Momo en vend sur la place de la gare.");
    } else if (stage === "ripe") {
      const got = harvestPlot(plot)!;
      const n = addItem(p, got.item, got.count);
      audio.deliver();
      notify(`${ITEMS[got.item].icon} Récolte : ${n} × ${ITEMS[got.item].name.toLowerCase()} !`);
      applyQuest({ type: "inventory" });
      persist();
    } else if (waterPlot(plot)) {
      audio.splash();
      notify(`Vous arrosez ${cropName(plot) === "potiron" ? "le" : "les"} ${cropName(plot)}${cropName(plot) === "potiron" ? "" : "s"}.`);
    } else notify(plotLabel(plot) + ".");
  };

  const castLine = () => {
    if (!body) return;
    if ((p.inventory.rod ?? 0) === 0) {
      notify("Il vous faut une canne à pêche : Momo en vend, et Ren en prête une.");
      return;
    }
    fishing = startFishing(Math.random, p.hour >= 19.5 || p.hour < 6 || weatherAt(p.day, p.hour) === "rain", fishingAssist);
    reelPressed = false;
    castFrom.set(body.x, body.y + 1.2, body.z);
    // Le pont vermillon traverse le milieu de l'étang : on lance à côté.
    let tx = Math.max(POND.x - POND.hw + 2.5, Math.min(POND.x + POND.hw - 2.5, body.x));
    if (Math.abs(tx - POND.x) < 3.5) tx = POND.x + (body.x < POND.x ? -3.5 : 3.5);
    const tz = Math.max(POND.z - POND.hd + 2.5, Math.min(POND.z + POND.hd - 2.5, body.z));
    bobberAt.set(tx, POND.y + 0.05, tz);
    body.heading = Math.atan2(tx - body.x, tz - body.z);
    body.vx = body.vz = 0;
    audio.jump();
    notify("Vous lancez la ligne… attendez que ça morde, puis appuyez sur E.");
  };

  const stopFishing = (text?: string) => {
    if (!fishing) return;
    fishing = null;
    touchReel = false;
    opts.onGauge?.(null);
    if (text) notify(text);
    emit(true);
  };

  const interact = () => {
    if (phase !== "playing" || dialogue || fishing || !body) return;
    const near = nearbyInteraction();
    if (!near) return;
    const w = near.what;
    if (w.kind === "npc") {
      const n = npcs.get(w.npc)!;
      n.talkUntil = time + 6;
      const lines = npcLines(p, w.npc, Math.floor(time / 20) + p.day);
      audio.talk();
      dialogue = { id: ++dialogueId, npc: w.npc, name: NPCS[w.npc].name, role: NPCS[w.npc].role, lines, shop: w.npc === "momo" };
      applyQuest({ type: "talk", npc: w.npc });
      if (w.npc === "hana" && p.quests.cat?.status === "done" && cat) {
        cat.home = { ...NPCS.hana.work, x: NPCS.hana.work.x - 2 };
      }
    } else if (w.kind === "cat" && cat) {
      audio.meow();
      playClip(cat.actor, "gesture-positive");
      if (currentStep(p, "cat")?.kind === "find") {
        p.catFollows = true;
        applyQuest({ type: "found", target: "cat" });
        notify("Mochi vous suit !");
      } else notify("Mochi ronronne.");
    } else if (w.kind === "fox" && fox) {
      if (currentStep(p, "fox")?.kind === "find") {
        applyQuest({ type: "found", target: "fox" });
        foxGuiding = true;
        if (stage.grid) walkTo(stage.grid, fox.walker, FOX_DEN);
        notify("Le renard file entre les arbres… suivez-le !");
      } else notify("Le renard vous observe, la queue en panache.");
    } else if (w.kind === "dog" && dog) {
      playClip(dog.actor, "gesture-positive");
      notify("Le chien remue la queue, tout content.");
    } else if (w.kind === "plot") tendPlot(w.index);
    else if (w.kind === "fish") castLine();
    else if (w.kind === "vending") {
      const r = buy(p, "ramune");
      notify(r.ok ? "Une ramune bien fraîche tombe du distributeur." : r.reason);
      if (r.ok) {
        audio.coin();
        applyQuest({ type: "inventory" });
      }
    }
    emit(true);
  };

  const makeAnimal = (pets: GLTF, name: string, height: number, at: { x: number; z: number }, speed: number): Animal | null => {
    const grid = stage.grid;
    const src = pets.scene.getObjectByName(`animal-${name}`);
    if (!src || !grid) return null;
    // Chaque animal du pack a ses propres clips, qui visent ses nœuds : on ne garde que ceux-là.
    const names = new Set<string>();
    src.traverse((o) => names.add(o.name));
    const clips = pets.animations.filter((c) => c.tracks.every((t) => names.has(t.name.slice(0, t.name.lastIndexOf(".")))));
    const root = src.clone(true);
    root.position.set(0, 0, 0);
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    root.scale.multiplyScalar(height / (box.max.y - box.min.y || 1));
    root.traverse((o) => o instanceof THREE.Mesh && (o.castShadow = !lowPower));
    const holder = new THREE.Group();
    holder.add(root);
    dynamic.add(holder);
    const mixer = new THREE.AnimationMixer(root);
    const actions: Record<string, THREE.AnimationAction> = {};
    for (const c of clips) actions[c.name] = mixer.clipAction(c);
    actions.idle?.play();
    if (actions["gesture-positive"]) {
      actions["gesture-positive"].setLoop(THREE.LoopOnce, 1);
      actions["gesture-positive"].clampWhenFinished = true;
    }
    const animal: Animal = { actor: { root: holder, mixer, actions, current: "idle" }, walker: createWalker(grid, at, speed), kind: name, wait: Math.random() * 3, home: at };
    animals.push(animal);
    return animal;
  };

  const build = async () => {
    const ok = await stage.load();
    if (disposed) return;
    const { city, grid } = stage;
    if (!ok || !city || !grid) {
      opts.onError("assets");
      return;
    }
    const [pets, strawberry, nature, bench, gardenKit] = stage.extras;

    // Habitants.
    for (const id of NPC_IDS) {
      const def = NPCS[id];
      const actor = stage.makeActor(def.character);
      if (!actor) continue;
      const { spot, visible } = scheduleSpot(def, p.hour);
      const walker = createWalker(grid, spot, 1.6);
      npcs.set(id, { actor, walker, visible, talkUntil: 0 });
    }

    // Animaux : Mochi, le renard, le chien de la place, des lapins au jardin, des cerfs au sanctuaire, des perroquets.
    if (pets) {
      cat = makeAnimal(pets, "cat", 0.55, p.quests.cat?.status === "done" ? { x: NPCS.hana.work.x - 2, z: NPCS.hana.work.z } : MOCHI_HOME, 2.2);
      fox = makeAnimal(pets, "fox", 0.6, p.quests.fox?.status === "done" ? FOX_DEN : FOX_HOME, 3.6);
      dog = makeAnimal(pets, "dog", 0.6, { x: 12, z: -27 }, 1.6);
      for (const at of [{ x: 60, z: 32 }, { x: 66, z: 30 }, { x: 70, z: 34 }]) makeAnimal(pets, "bunny", 0.4, at, 1.4);
      if (!lowPower) for (const at of [{ x: 20, z: 80 }, { x: -24, z: 76 }]) makeAnimal(pets, "deer", 1.2, at, 1.2);
    }

    // Jardin de la vieille ville : bancs, fleurs et buissons du Nature Kit.
    const flowerNames = ["flower_purpleA", "flower_redA", "flower_yellowA"];
    const placeProp = (src: THREE.Object3D | undefined, at: { x: number; z: number }, height: number, rot = 0) => {
      const o = stage.normalized(src, height);
      if (!o) return;
      o.position.set(at.x, stage.groundY(at.x, at.z), at.z);
      o.rotation.y = rot;
      o.traverse((m) => m instanceof THREE.Mesh && (m.castShadow = !lowPower));
      dynamic.add(o);
    };
    for (const [x, z, r] of [[58, 28, 0], [70, 28, 0], [-4, 26, Math.PI], [4, 34, 0], [-14, -34, Math.PI / 2]] as const) placeProp(bench?.scene, { x, z }, 0.9, r);
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * Math.PI * 2;
      placeProp(nature?.scene.getObjectByName(flowerNames[k % 3]!), { x: 64 + Math.cos(a) * 7, z: 32 + Math.sin(a) * 3.5 }, 0.5, a);
    }
    for (const [x, z] of [[55, 34], [73, 34], [58, 36]] as const) placeProp(nature?.scene.getObjectByName("plant_bushDetailed"), { x, z }, 0.9, x);

    // Objets à ramasser : pétales sous les arbres, fleurs au jardin et à la fleuriste, fraises, pièces. Ils repoussent chaque jour.
    const rand = (() => {
      let s = 1234;
      return () => (s = (s * 16807) % 2147483647) / 2147483647;
    })();
    const petalGeo = keep(new THREE.CircleGeometry(0.16, 5).scale(1, 0.6, 1));
    const petalMat = keep(new THREE.MeshStandardMaterial({ color: "#ffb3d1", emissive: new THREE.Color("#ff7eb6"), emissiveIntensity: 0.35, side: THREE.DoubleSide }));
    const coinGeo = keep(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 20).rotateX(Math.PI / 2));
    const coinMat = keep(new THREE.MeshStandardMaterial({ color: "#ffd166", metalness: 0.8, roughness: 0.25, emissive: new THREE.Color("#a87900"), emissiveIntensity: 0.3 }));
    const ringGeo = keep(new THREE.RingGeometry(0.4, 0.5, 24).rotateX(-Math.PI / 2));
    const ringMat = keep(new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.55, depthWrite: false }));
    const addPickup = (id: string, item: Pickup["item"], at: { x: number; z: number }) => {
      const spot = nearestWalkable(grid, at, 3);
      if (!spot) return;
      const g = new THREE.Group();
      if (item === "petal")
        for (let k = 0; k < 3; k++) {
          const m = new THREE.Mesh(petalGeo, petalMat);
          m.rotation.set(rand() * 3, rand() * 3, rand() * 3);
          m.position.set((rand() - 0.5) * 0.3, rand() * 0.2, (rand() - 0.5) * 0.3);
          g.add(m);
        }
      else if (item === "coin") g.add(new THREE.Mesh(coinGeo, coinMat));
      else if (item === "flower") {
        const f = stage.normalized(nature?.scene.getObjectByName(flowerNames[pickups.length % 3]!), 0.45);
        if (f) g.add(f);
      } else if (item === "strawberry") {
        const f = stage.normalized(strawberry?.scene, 0.4);
        if (f) g.add(f);
      }
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = -0.38;
      g.add(ring);
      const y = stage.groundY(spot.x, spot.z);
      g.position.set(spot.x, y + 0.4, spot.z);
      dynamic.add(g);
      pickups.push({ id, item, x: spot.x, z: spot.z, y, mesh: g });
    };
    city.trees.forEach((t, i) => {
      if (rand() < (lowPower ? 0.5 : 0.75)) addPickup(`petal-${i}`, "petal", { x: t.x + (rand() - 0.5) * 6, z: t.z + (rand() - 0.5) * 6 });
    });
    for (let k = 0; k < 10; k++) addPickup(`flower-${k}`, "flower", k < 6 ? { x: 56 + rand() * 16, z: 26 + rand() * 10 } : { x: -14 + rand() * 6, z: 26 + rand() * 10 });
    for (let k = 0; k < 8; k++) addPickup(`strawberry-${k}`, "strawberry", randomSpot(rand, { x: 0, z: 0 }, 60));
    for (let k = 0; k < 14; k++) addPickup(`coin-${k}`, "coin", randomSpot(rand));

    // Potager : six parcelles, une clôture basse, et les modèles de chaque stade de pousse.
    const kit = (name: string, height: number) => stage.normalized(gardenKit?.scene.getObjectByName(name), height);
    const soilModel = kit("crops_dirtSingle", 0.12);
    garden = {
      sprout: kit("crops_leafsStageA", 0.4),
      leaves: kit("crops_leafsStageB", 0.6),
      crops: { turnip: kit("crop_turnip", 0.55), carrot: kit("crop_carrot", 0.6), pumpkin: kit("crop_pumpkin", 0.85) },
    };
    for (const spot of PLOT_SPOTS) {
      const group = new THREE.Group();
      group.position.set(spot.x, stage.groundY(spot.x, spot.z), spot.z);
      let dirt: THREE.MeshStandardMaterial | null = null;
      const soil = soilModel?.clone(true);
      if (soil) {
        soil.scale.multiplyScalar(2.2);
        soil.traverse((m) => {
          if (!(m instanceof THREE.Mesh) || Array.isArray(m.material)) return;
          dirt ??= keep((m.material as THREE.MeshStandardMaterial).clone());
          m.material = dirt;
          m.receiveShadow = true;
        });
        soil.userData.base = true;
        group.add(soil);
      }
      dynamic.add(group);
      plotViews.push({ group, dirt, key: "" });
    }
    // Clôture basse autour du potager, ouverte au sud.
    const fence = kit("fence_simple", 0.5);
    if (fence) {
      const len = new THREE.Box3().setFromObject(fence).getSize(new THREE.Vector3()).x || 1;
      const side = (x0: number, z0: number, x1: number, z1: number, gap = false) => {
        const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / len));
        for (let k = 0; k < n; k++) {
          if (gap && Math.abs(k - (n - 1) / 2) < 1) continue;
          const t = (k + 0.5) / n;
          placeProp(fence, { x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t }, 0.5, Math.atan2(-(z1 - z0), x1 - x0));
        }
      };
      const [x0, x1, z0, z1] = [GARDEN.x - 4.2, GARDEN.x + 4.2, GARDEN.z - 2.8, GARDEN.z + 2.8];
      side(x0, z0, x1, z0, true);
      side(x0, z1, x1, z1);
      side(x0, z0, x0, z1);
      side(x1, z0, x1, z1);
    }

    // Carpes koï de l'étang : le plan d'eau, opaque, cache leur moitié inférieure.
    const koiBody = keep(new THREE.SphereGeometry(0.5, 12, 8).scale(0.34, 0.26, 1));
    const koiTail = keep(new THREE.ConeGeometry(0.16, 0.36, 8).rotateX(-Math.PI / 2).scale(1, 0.3, 1).translate(0, 0, -0.6));
    const koiColors = ["#ff7a3d", "#ffffff", "#ff5a4a", "#f4f1ea", "#ffb347", "#ffd45c"].map((c) => keep(new THREE.MeshStandardMaterial({ color: c, roughness: 0.4 })));
    for (let k = 0; k < (lowPower ? 5 : 9); k++) {
      const mat = koiColors[k % koiColors.length]!;
      const fish = new THREE.Group();
      fish.add(new THREE.Mesh(koiBody, mat), new THREE.Mesh(koiTail, mat));
      fish.scale.setScalar(1 + rand() * 0.5);
      fish.position.y = POND.y + 0.01;
      dynamic.add(fish);
      koi.push({ mesh: fish, rx: 3 + rand() * 9, rz: 1.5 + rand() * 3, speed: (0.15 + rand() * 0.2) * (k % 2 ? 1 : -1), phase: rand() * Math.PI * 2 });
    }

    // Flotteur et ligne.
    const float = new THREE.Group();
    const red = new THREE.Mesh(keep(new THREE.SphereGeometry(0.1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2)), keep(new THREE.MeshStandardMaterial({ color: "#ff3b3b" })));
    const white = new THREE.Mesh(keep(new THREE.SphereGeometry(0.1, 12, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)), keep(new THREE.MeshStandardMaterial({ color: "#ffffff" })));
    float.add(red, white);
    float.visible = false;
    dynamic.add(float);
    bobber = float;
    line = new THREE.Line(keep(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()])), keep(new THREE.LineBasicMaterial({ color: "#f4f1ea", transparent: true, opacity: 0.8 })));
    line.frustumCulled = false;
    line.visible = false;
    dynamic.add(line);

    // Omamori caché dans la tanière du renard.
    const charm = new THREE.Group();
    const bag = new THREE.Mesh(keep(new THREE.BoxGeometry(0.28, 0.4, 0.08)), keep(new THREE.MeshStandardMaterial({ color: "#d94b4b", emissive: new THREE.Color("#ff4d6d"), emissiveIntensity: 0.6 })));
    const knot = new THREE.Mesh(keep(new THREE.TorusGeometry(0.06, 0.02, 8, 16)), keep(new THREE.MeshStandardMaterial({ color: "#ffd166", metalness: 0.6 })));
    knot.position.y = 0.24;
    charm.add(bag, knot);
    const den = nearestWalkable(grid, FOX_DEN) ?? FOX_DEN;
    charm.position.set(den.x, stage.groundY(den.x, den.z) + 0.6, den.z);
    charm.visible = false;
    dynamic.add(charm);
    omamori = charm;

    const shape = new THREE.Shape();
    shape.moveTo(0, 1.1);
    shape.lineTo(0.7, 0.1);
    shape.lineTo(0.25, 0.1);
    shape.lineTo(0.25, -0.8);
    shape.lineTo(-0.25, -0.8);
    shape.lineTo(-0.25, 0.1);
    shape.lineTo(-0.7, 0.1);
    shape.closePath();
    arrow = new THREE.Mesh(
      keep(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2)),
      keep(new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide })),
    );
    arrow.renderOrder = 5;
    dynamic.add(arrow);

    if (opts.minimap) minimap = createMinimap(opts.minimap, grid);
    const start = (p.pos && nearestWalkable(grid, p.pos)) || city.spawn;
    body = createBody(grid, start.x, start.z);
    spawnPlayer();
    applyQuest({ type: "matsuri", stars: opts.matsuriStars });
    applyQuest({ type: "inventory" });
    phase = "ready";
    emit(true);
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };

  const WEATHER_NEWS: Record<Weather, string> = {
    clear: "Le soleil revient sur le village.",
    cloudy: "Le ciel se couvre.",
    rain: "Il se met à pleuvoir : le potager s'arrose tout seul, et les koï dorées mordent mieux.",
    snow: "Il neige sur Sakura Village.",
  };
  const updateWeather = (dt: number) => {
    const w = weatherAt(p.day, p.hour);
    const first = weather === null;
    if (w !== weather) {
      if (!first && phase === "playing") notify(WEATHER_NEWS[w]);
      weather = w;
    }
    const t = weatherTargets(w);
    // Au chargement, la météo est déjà installée : la neige tient si elle est tombée depuis le début de l'hiver.
    if (first) {
      const winterStart = p.day - ((p.day - 1) % SEASON_DAYS);
      const snowed = seasonOf(p.day) === "winter" && Array.from({ length: p.day - winterStart + 1 }, (_, i) => winterStart + i).some((d) => weatherAt(d, 6) === "snow" || (d < p.day || p.hour >= 12 ? weatherAt(d, 18) === "snow" : false));
      Object.assign(sky, { overcast: t.overcast, rain: t.rain, snow: t.snow, cover: snowed ? 1 : 0 });
    }
    const k = 1 - Math.exp(-dt / 6);
    sky.overcast += (t.overcast - sky.overcast) * k;
    sky.rain += (t.rain - sky.rain) * k;
    sky.snow += (t.snow - sky.snow) * k;
    if (sky.snow > 0.3) sky.cover = Math.min(1, sky.cover + dt / 90);
    else if (seasonOf(p.day) !== "winter") sky.cover = Math.max(0, sky.cover - dt / 60);
    if (sky.rain > 0.5) waterAll(p.plots);
    precip.set(sky.rain, sky.snow);
    const ground = stage.city?.ground ?? [];
    groundBase ??= ground.map((m) => m.color.clone());
    ground.forEach((m, i) => m.color.copy(groundBase![i]!).lerp(SNOW, sky.cover * 0.85));
    const sound = Math.round(sky.rain * 20) / 20;
    if (sound !== sky.sound) {
      sky.sound = sound;
      audio.rain(sound);
    }
  };

  const randomSpot = (...args: Parameters<typeof stage.randomWalkable>) => {
    const v = stage.randomWalkable(...args);
    return { x: v.x, z: v.y };
  };

  const spawnPlayer = () => {
    if (player) dynamic.remove(player.root);
    player = stage.makeActor(p.character);
    if (player?.actions.jump) player.actions.jump.setLoop(THREE.LoopOnce, 1);
  };

  let lastEmit = 0;
  let lastKey = "";
  const emit = (force = false) => {
    const now = performance.now();
    if (!force && now - lastEmit < 120) return;
    lastEmit = now;
    const obj = activeObjective(p);
    const target = phase === "playing" ? objectiveTarget() : null;
    const near = phase === "playing" && !dialogue && !fishing ? nearbyInteraction() : null;
    const state: ExploreState = {
      phase,
      loaded,
      clock: clockText(p.hour),
      season: seasonOf(p.day),
      weather: weatherAt(p.day, p.hour),
      day: p.day,
      night: p.hour >= 19.5 || p.hour < 6,
      yen: p.yen,
      energy: Math.round(p.energy),
      boostSeconds: Math.max(0, Math.ceil(boostUntil - time)),
      inventory: { ...p.inventory },
      quests: QUEST_IDS.map((id) => {
        const step = currentStep(p, id);
        return { id, title: QUESTS[id].title, description: QUESTS[id].description, status: p.quests[id]!.status, step: step ? stepText(p, step) : null };
      }),
      objective: obj
        ? {
            title: obj.title,
            text: obj.text,
            distance: target && body ? Math.round(Math.hypot(target.x - body.x, target.z - body.z)) : null,
            direction: target && body ? direction(body, target) : null,
          }
        : null,
      prompt: near?.label ?? null,
      dialogue,
      mapView,
      catFollows: p.catFollows,
      unlocked: [...p.unlocked],
      character: p.character,
      notices: [...notices],
      stats: debug ? stats : null,
      quality: stage.quality,
      fishing: fishing?.phase ?? null,
    };
    const key = JSON.stringify({ ...state, objective: state.objective && { ...state.objective, distance: Math.round((state.objective.distance ?? 0) / 5) } });
    if (key === lastKey) return;
    lastKey = key;
    opts.onState(state);
  };

  let raf = 0;
  let last = performance.now();
  let acc = 0;
  let fpsFrames = 0;
  let fpsAt = 0;
  let updateMs = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const frameMs = now - last;
    const dt = Math.min(0.1, frameMs / 1000);
    last = now;
    const { grid, city } = stage;
    if (paused || !grid || !city || !body) return;
    const t0 = performance.now();
    time += dt;
    const playing = phase === "playing" && !mapView && !dialogue;

    // Temps qui passe : la journée avance, les objets repoussent à minuit.
    if (phase === "playing") {
      p.hour += dt / HOUR_SECONDS;
      growPlots(p.plots, dt / HOUR_SECONDS);
      if (p.hour >= 24) {
        p.hour -= 24;
        p.day++;
        p.collected = [];
        const season = seasonOf(p.day);
        notify(season !== seasonOf(p.day - 1) ? `Jour ${p.day} : ${SEASON_INFO[season].name.toLowerCase()} arrive à Sakura Village !` : `Jour ${p.day} : de nouveaux pétales sont tombés.`);
        persist();
      }
    }

    if (playing) {
      acc += dt;
      while (acc >= DT) {
        acc -= DT;
        let x = (held("arrowright", "d") ? 1 : 0) - (held("arrowleft", "a", "q") ? 1 : 0);
        let y = (held("arrowup", "w", "z") ? 1 : 0) - (held("arrowdown", "s") ? 1 : 0);
        let run = held("shift") || touchRun;
        const pad = Array.from(navigator.getGamepads?.() ?? []).find((g) => g?.connected);
        if (pad) {
          if (Math.hypot(pad.axes[0] ?? 0, pad.axes[1] ?? 0) > 0.15) {
            x = pad.axes[0] ?? 0;
            y = -(pad.axes[1] ?? 0);
          }
          if (Math.abs(pad.axes[2] ?? 0) > 0.15) orbit.rotate(-(pad.axes[2] ?? 0) * 2.4 * DT, (pad.axes[3] ?? 0) * 1.2 * DT);
          run ||= (pad.buttons[7]?.value ?? 0) > 0.3;
          if (pad.buttons[0]?.pressed) jumpQueued = true;
        }
        if (Math.hypot(touch.x, touch.y) > 0.1) [x, y] = [touch.x, touch.y];
        if (fishing) {
          if (Math.hypot(x, y) > 0.3) stopFishing("Vous rangez la canne.");
          x = y = 0;
          run = false;
          jumpQueued = false;
        }
        if (held("u")) orbit.rotate(1.8 * DT);
        if (held("o")) orbit.rotate(-1.8 * DT);
        const boost = time < boostUntil;
        const moving = Math.hypot(x, y) > 0.1;
        run = run && moving && p.energy > 1;
        if (run && !boost) p.energy = Math.max(0, p.energy - RUN_DRAIN * DT);
        else if (!run) p.energy = Math.min(ENERGY_MAX, p.energy + ENERGY_REGEN * DT);
        if (p.energy <= 1 && moving && (held("shift") || touchRun) && !exhaustedWarned) {
          exhaustedWarned = true;
          notify("À bout de souffle ! Mangez quelque chose ou reposez-vous pour courir à nouveau.");
        }
        if (p.energy > 30) exhaustedWarned = false;
        const d = orbit.toWorld(x, y);
        const events = stepBody(grid, body, { ...d, run, jump: jumpQueued, boost }, DT);
        jumpQueued = false;
        if (events.includes("jump")) audio.jump();
      }
    } else {
      acc = 0;
      jumpQueued = false;
    }

    // Ramassage automatique au passage.
    for (const k of pickups) {
      const taken = p.collected.includes(k.id);
      k.mesh.visible = !taken;
      if (taken) continue;
      if (!opts.reducedMotion) {
        k.mesh.rotation.y = time * 1.4 + k.x;
        k.mesh.position.y = k.y + 0.4 + Math.sin(time * 2.2 + k.z) * 0.08;
      }
      if (playing && Math.hypot(k.x - body.x, k.z - body.z) < PICK_RADIUS && Math.abs(k.y - body.y) < 1.5) {
        if (k.item === "coin") {
          p.yen += 20;
          p.collected.push(k.id);
          audio.coin();
          notify("+20 ¥");
        } else if (addItem(p, k.item) > 0) {
          p.collected.push(k.id);
          audio.pickup();
          notify(`${ITEMS[k.item].icon} ${ITEMS[k.item].name} ramassé${k.item === "flower" || k.item === "strawberry" ? "e" : ""}.`);
          applyQuest({ type: "inventory" });
        }
      }
    }
    if (omamori) {
      const step = currentStep(p, "fox");
      omamori.visible = step?.kind === "collect";
      if (!opts.reducedMotion) omamori.rotation.y = time * 2;
      if (omamori.visible && playing && Math.hypot(omamori.position.x - body.x, omamori.position.z - body.z) < PICK_RADIUS + 0.4) {
        addItem(p, "omamori");
        audio.pickup();
        notify(`${ITEMS.omamori.icon} ${ITEMS.omamori.name} trouvé !`);
        applyQuest({ type: "inventory" });
      }
    }

    // Pêche : lancer, attente, touche, combat avec le poisson.
    if (fishing && playing) {
      const f = fishing;
      const ev = stepFishing(f, { press: reelPressed, hold: held("e") || touchReel }, dt, Math.random);
      reelPressed = false;
      if (ev === "landed") audio.splash();
      else if (ev === "bite") {
        audio.bite();
        notify("Ça mord ! Appuyez sur E pour ferrer.");
      } else if (ev === "hooked") notify("Ferré ! Maintenez E pour garder le poisson dans la zone.");
      else if (ev === "early") stopFishing("Trop tôt : le poisson a eu peur.");
      else if (ev === "escaped") stopFishing("Trop tard, le poisson a filé.");
      else if (ev === "lost") {
        audio.full();
        stopFishing("La ligne s'est détendue : le poisson s'est échappé.");
      } else if (ev === "caught") {
        const n = addItem(p, f.fish);
        p.caught[f.fish] = (p.caught[f.fish] ?? 0) + 1;
        audio.star();
        stopFishing(n ? `${ITEMS[f.fish].icon} Vous avez pêché : ${ITEMS[f.fish].name.toLowerCase()} !` : "Prise relâchée : votre sac est plein pour ce poisson.");
        applyQuest({ type: "inventory" });
        persist();
      }
      if (ev) emit(true);
      if (fishing?.phase === "reel") opts.onGauge?.({ fish: f.fishPos, zone: f.zone, size: zoneSize(f), progress: f.progress, inZone: fishInZone(f) });
    }
    if (bobber && line) {
      bobber.visible = line.visible = !!fishing && !mapView;
      if (fishing) {
        const tip = castFrom.set(body.x + Math.sin(body.heading) * 0.6, body.y + 1.5, body.z + Math.cos(body.heading) * 0.6);
        const k = fishing.phase === "cast" ? 1 - fishing.t / CAST_SECONDS : 1;
        bobber.position.lerpVectors(tip, bobberAt, k);
        bobber.position.y = THREE.MathUtils.lerp(tip.y, bobberAt.y, k) + Math.sin(k * Math.PI) * 1.5;
        if (fishing.phase === "wait") bobber.position.y += Math.sin(time * 2.4) * 0.02;
        else if (fishing.phase === "bite") bobber.position.y -= 0.08 + Math.abs(Math.sin(time * 26)) * 0.05;
        else if (fishing.phase === "reel") bobber.position.x += (fishing.fishPos - 0.5) * 0.8;
        const pos = line.geometry.getAttribute("position") as THREE.BufferAttribute;
        pos.setXYZ(0, tip.x, tip.y, tip.z);
        pos.setXYZ(1, bobber.position.x, bobber.position.y, bobber.position.z);
        pos.needsUpdate = true;
      }
    }

    // Potager : un modèle par stade, la terre fonce quand elle est arrosée.
    plotViews.forEach((v, i) => {
      const plot = p.plots[i]!;
      const st = plotStage(plot);
      const wet = plot.water > 0 && st !== "ripe";
      const key = `${plot.crop}:${st}:${wet}`;
      if (key === v.key) return;
      v.key = key;
      if (v.dirt) {
        v.dirt.userData.base ??= v.dirt.color.clone();
        v.dirt.color.copy(v.dirt.userData.base as THREE.Color).multiplyScalar(wet ? 0.55 : 1);
      }
      for (const c of [...v.group.children]) if (!c.userData.base) v.group.remove(c);
      const src = st === "sprout" ? garden?.sprout : st === "growing" ? garden?.leaves : st === "ripe" && plot.crop ? garden?.crops[plot.crop] : undefined;
      if (!src) return;
      for (const dx of plot.crop === "pumpkin" ? [0] : [-0.35, 0.35]) {
        const o = src.clone(true);
        o.position.x = dx;
        o.rotation.y = i + dx;
        o.traverse((m) => m instanceof THREE.Mesh && (m.castShadow = !lowPower));
        v.group.add(o);
      }
    });

    for (const k of koi) {
      const a = k.phase + time * k.speed;
      k.mesh.position.x = POND.x + Math.cos(a) * k.rx;
      k.mesh.position.z = POND.z + Math.sin(a) * k.rz;
      k.mesh.rotation.y = Math.atan2(-Math.sin(a) * k.rx * Math.sign(k.speed), Math.cos(a) * k.rz * Math.sign(k.speed));
    }

    // Joueur.
    if (player) {
      player.root.position.set(body.x, body.y, body.z);
      player.root.rotation.y = body.heading;
      const speed = speedOf(body);
      playClip(player, !body.grounded && player.actions.jump ? "jump" : speed > 5 ? "sprint" : speed > 0.3 ? "walk" : "idle", 0.15);
      player.mixer.update(dt);
    }

    // Habitants : routine selon l'heure, chemin A* entre poste de travail, place du soir et maison.
    for (const [id, n] of npcs) {
      const { spot, visible } = scheduleSpot(NPCS[id], p.hour);
      walkTo(grid, n.walker, spot);
      const talking = time < n.talkUntil;
      if (!talking) stepWalker(n.walker, dt);
      const arrived = !n.walker.path.length;
      n.visible = visible || !arrived;
      n.actor.root.visible = n.visible;
      n.actor.root.position.set(n.walker.x, stage.groundY(n.walker.x, n.walker.z), n.walker.z);
      if (talking) n.walker.heading = Math.atan2(body.x - n.walker.x, body.z - n.walker.z);
      n.actor.root.rotation.y = n.walker.heading;
      playClip(n.actor, n.walker.moving && !talking ? "walk" : "idle");
      n.actor.mixer.update(dt);
    }

    // Animaux.
    for (const a of animals) {
      const w = a.walker;
      if (a === cat && p.catFollows) {
        const d = Math.hypot(body.x - w.x, body.z - w.z);
        if (d > 25) {
          const spot = nearestWalkable(grid, { x: body.x - Math.sin(body.heading) * 1.5, z: body.z - Math.cos(body.heading) * 1.5 }) ?? body;
          w.x = spot.x;
          w.z = spot.z;
          w.path = [];
        } else if (d > 2) walkTo(grid, w, body);
        else w.path = [];
        stepWalker(w, dt, d > 6 ? 6.5 : 3.5);
      } else if (a === fox && foxGuiding) {
        // Le renard attend le joueur s'il le distance trop.
        const d = Math.hypot(body.x - w.x, body.z - w.z);
        if (d < 9) stepWalker(w, dt);
        else w.moving = false;
        if (!w.path.length && Math.hypot(body.x - FOX_DEN.x, body.z - FOX_DEN.z) < 5) {
          foxGuiding = false;
          applyQuest({ type: "reach", place: "foxDen" });
          notify("Le renard s'assoit et regarde un petit sac rouge…");
        }
      } else if (a.wait > 0) {
        a.wait -= dt;
        w.moving = false;
      } else if (!stepWalker(w, dt)) {
        a.wait = 2 + Math.random() * 5;
        walkTo(grid, w, randomSpot(Math.random, a.home, a === cat || a === fox ? 3 : 6));
      }
      a.actor.root.position.set(w.x, stage.groundY(w.x, w.z), w.z);
      a.actor.root.rotation.y = w.heading;
      const busy = a.actor.current === "gesture-positive" && a.actor.actions["gesture-positive"]?.isRunning();
      if (!busy) playClip(a.actor, w.moving ? (w.speed > 3 || (a === cat && p.catFollows) ? "run" : "walk") : "idle");
      a.actor.mixer.update(dt);
    }

    // Flèche vers l'objectif.
    const target = phase === "playing" ? objectiveTarget() : null;
    if (arrow) {
      arrow.visible = !!target && !mapView && Math.hypot(target.x - body.x, target.z - body.z) > 4;
      if (target) {
        const a = Math.atan2(target.x - body.x, target.z - body.z);
        arrow.position.set(body.x + Math.sin(a) * 2.2, body.y + 0.08, body.z + Math.cos(a) * 2.2);
        arrow.rotation.y = a + Math.PI;
      }
    }

    city.update(time);
    updateWeather(dt);
    stage.applySky(SKY_24H, p.hour, sky.overcast);
    const focus = new THREE.Vector3(body.x, body.y, body.z);
    if (mapView) {
      const span = Math.max(AREA.maxX - AREA.minX, AREA.maxZ - AREA.minZ);
      camera.position.set(0, span * (camera.aspect < 1 ? 1.6 : 1), (AREA.minZ + AREA.maxZ) / 2 - 20);
      camera.lookAt(0, 0, (AREA.minZ + AREA.maxZ) / 2);
    } else orbit.update(focus, grid, dt);
    const season = seasonOf(p.day);
    const style = season === "autumn" ? "maple" : "sakura";
    if (style !== petalStyle) {
      petalStyle = style;
      petals.setStyle(style);
    }
    petals.visible = !mapView && (season === "spring" || season === "autumn");
    petals.update(camera.position, time, dt);
    precip.visible = !mapView;
    precip.update(focus, time, dt);
    updateMs = updateMs * 0.9 + (performance.now() - t0) * 0.1;
    stage.render(mapView ? new THREE.Vector3(0, 0, (AREA.minZ + AREA.maxZ) / 2) : focus, time, mapView ? 110 : 34, mapView);

    if (minimap && Math.floor(time * 10) !== Math.floor((time - dt) * 10)) {
      const markers: MinimapMarker[] = [];
      for (const [id, n] of npcs) if (n.visible) markers.push({ x: n.walker.x, z: n.walker.z, color: "#ffd166", label: NPCS[id].name.charAt(0), size: 1.1 });
      if (cat) markers.push({ x: cat.walker.x, z: cat.walker.z, color: "#ff9ec7", size: 0.7 });
      if (target) markers.push({ x: target.x, z: target.z, color: "#ffffff", size: 0.7 });
      minimap.draw(body, markers);
    }

    fpsFrames++;
    if (now - fpsAt > 500) {
      const info = renderer.info;
      stats = {
        fps: Math.round((fpsFrames * 1000) / (now - fpsAt)),
        frameMs: Math.round(frameMs * 10) / 10,
        updateMs: Math.round(updateMs * 100) / 100,
        calls: info.render.calls,
        triangles: info.render.triangles,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
        batch: stage.batched,
      };
      fpsFrames = 0;
      fpsAt = now;
    }

    saveTimer += dt;
    if (phase === "playing" && saveTimer > AUTOSAVE_SECONDS) persist();
    emit();
  };

  emit(true);
  void build();

  const cellOk = (x: number, z: number) => !!stage.grid && cellOf(stage.grid, x, z) >= 0;

  return {
    start() {
      if (phase === "loading") return;
      phase = "playing";
      audio.unlock();
      const obj = activeObjective(p);
      notify(obj ? `Objectif : ${obj.text}.` : "Bonne promenade dans Sakura Village !");
      keys.clear();
      container.focus();
      emit(true);
    },
    setPaused(v) {
      paused = v;
      if (!v) last = performance.now();
      else persist();
    },
    setMuted(m) {
      audio.muted = m;
    },
    setMapView(on) {
      mapView = on;
      if (on) stopFishing();
      emit(true);
    },
    setTouch(stick, run) {
      touch = stick;
      touchRun = run;
    },
    setDebug(on) {
      debug = on;
      emit(true);
    },
    setQuality(q) {
      stage.setQuality(q);
      emit(true);
    },
    setFishingAssist(on) {
      fishingAssist = on;
      if (fishing) fishing.assist = on;
    },
    reel(hold) {
      if (hold && !touchReel) reelPressed = true;
      touchReel = hold;
    },
    stopFishing() {
      stopFishing("Vous rangez la canne.");
    },
    jump() {
      if (!dialogue && !fishing) jumpQueued = true;
    },
    interact,
    closeDialogue() {
      dialogue = null;
      container.focus();
      emit(true);
    },
    use(item) {
      const crop = cropForSeed(item);
      if (crop) {
        const index = body ? nearestPlot(body, PLOT_RADIUS * 1.5, true) : -1;
        if (index >= 0) plant(index, crop);
        else notify("Approchez-vous d'une parcelle libre du potager, dans le jardin de la vieille ville.");
        emit(true);
        return;
      }
      const r = useItem(p, item);
      if (r.ok) {
        if (r.boost) boostUntil = time + r.boost;
        notify(`${ITEMS[item].icon} Miam ! +${Math.round(r.energy)} d'énergie${r.boost ? `, turbo ${r.boost} s` : ""}.`);
        audio.pickup();
        applyQuest({ type: "inventory" });
      } else notify(r.reason);
      emit(true);
    },
    drop(item) {
      const n = p.inventory[item] ?? 0;
      if (n > 0 && ITEMS[item].category !== "quête") {
        if (n > 1) p.inventory[item] = n - 1;
        else delete p.inventory[item];
        notify(`${ITEMS[item].name} jeté.`);
      } else notify("Cet objet est trop important pour être jeté.");
      emit(true);
    },
    buy(item) {
      const r = buy(p, item);
      notify(r.ok ? `${ITEMS[item].icon} ${ITEMS[item].name} acheté.` : r.reason);
      if (r.ok) {
        audio.coin();
        applyQuest({ type: "inventory" });
        persist();
      }
      emit(true);
    },
    sell(item) {
      const r = sell(p, item);
      notify(r.ok ? `${ITEMS[item].name} vendu ${ITEMS[item].sell} ¥.` : r.reason);
      if (r.ok) {
        audio.coin();
        persist();
      }
      emit(true);
    },
    buyCharacter(index) {
      const r = buyCharacter(p, index);
      notify(r.ok ? "Nouveau personnage disponible !" : r.reason);
      if (r.ok) persist();
      emit(true);
    },
    setCharacter(index) {
      if (!p.unlocked.includes(index) || index === p.character) return;
      p.character = index;
      spawnPlayer();
      persist();
      emit(true);
    },
    reset() {
      const { grid, city } = stage;
      Object.assign(p, newProgress());
      notices.length = 0;
      dialogue = null;
      foxGuiding = false;
      boostUntil = 0;
      stopFishing();
      if (grid && city) {
        body = createBody(grid, city.spawn.x, city.spawn.z);
        for (const [a, home] of [[cat, MOCHI_HOME], [fox, FOX_HOME]] as const) {
          if (!a) continue;
          const spot = nearestWalkable(grid, home) ?? home;
          Object.assign(a.walker, { x: spot.x, z: spot.z, path: [], goal: null });
          a.home = home;
        }
      }
      spawnPlayer();
      persist();
      emit(true);
    },
    save() {
      persist();
      notify("Partie sauvegardée.");
      emit(true);
    },
    dispose() {
      disposed = true;
      if (body && cellOk(body.x, body.z) && phase === "playing") persist();
      cancelAnimationFrame(raf);
      container.removeEventListener("keydown", onKeyDown);
      container.removeEventListener("keyup", onKeyUp);
      container.removeEventListener("blur", onBlur);
      orbit.dispose();
      petals.dispose();
      precip.dispose();
      audio.dispose();
      stage.dispose();
    },
  };
}
