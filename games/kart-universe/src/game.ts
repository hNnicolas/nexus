import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import type { NexusGameSDK } from "@nexus/game-sdk";
import { AI_PROFILES, aiInput } from "./ai";
import { createAudio } from "./audio";
import { createControls, type TouchControls } from "./input";
import { COUNTDOWN_TICKS, ITEM_NAMES, SIM_HZ, SPIN_TICKS, STEER_STEPS, createRace, type ItemKind, type KartInput, type Race } from "./race";
import { loadKartAssets, type KartAssets } from "./scene/assets";
import { buildItemsVisual, type ItemsVisual } from "./scene/items-mesh";
import { buildAtomicKart, buildKart, buildModelKart, type KartVisual } from "./scene/kart-mesh";
import { buildTrackVisual } from "./scene/track-mesh";
import { buildCoastWorld } from "./scene/coast-world";
import { buildWorld } from "./scene/world";
import { TRACKS, getTrack } from "./tracks";

const STEP = 1 / SIM_HZ;
export const PLAYER = 0;
export const DRIVERS = [
  { name: "Vous", color: "#2fc4d6", model: "kart-oopi", pilot: "moon_walk_astronaut", seated: false },
  { name: "Nova", color: "#ff5a8a", model: "kart-oodi", pilot: "lost_astronaut", seated: false },
  { name: "Rivet", color: "#ffd166", model: "kart-ooli", pilot: "low_poly_robot", seated: false },
  { name: "Zéphyr", color: "#9a75ff", model: "kart-oobi", pilot: "scifi_pilot", seated: true },
  { name: "Kiwi", color: "#7bd389", model: "kart-oozi", pilot: "low_poly_character", seated: false },
] as const;

export type KartPhase = "loading" | "countdown" | "racing" | "finished";

export interface KartAnnouncement {
  id: number;
  /** Texte court affiché à l'écran ; vide si rien à afficher. */
  title: string;
  message: string;
}

export interface KartState {
  phase: KartPhase;
  trackName: string;
  /** 3, 2, 1 pendant le compte à rebours, 0 ensuite. */
  countdown: number;
  lap: number;
  laps: number;
  place: number;
  karts: number;
  raceMs: number;
  lastLapMs: number | null;
  bestLapMs: number | null;
  speedKmh: number;
  boosting: boolean;
  driftLevel: 0 | 1 | 2;
  wrongWay: boolean;
  standings: { name: string; color: string; player: boolean }[];
  announcement: KartAnnouncement | null;
  /** Objet tenu ; `ready` faux pendant la roulette. */
  item: { kind: ItemKind; name: string; ready: boolean } | null;
  shielded: boolean;
  spinning: boolean;
}

export interface KartResult {
  place: number;
  karts: number;
  raceMs: number;
  bestLapMs: number;
}

export interface KartPerf {
  fps: number;
  drawCalls: number;
  triangles: number;
  pixelRatio: number;
  bloom: boolean;
}

export type KartError = "webgl";

export interface KartMountOptions {
  sdk: NexusGameSDK;
  /** URL de base des assets, ex. "/assets/kart-universe". */
  assetBase: string;
  reducedMotion: boolean;
  trackId?: string | null;
  /** Démo : le kart du joueur est piloté par l'IA (captures, vitrine) ; aucun temps n'est retenu. */
  autopilot?: boolean;
  onState(state: KartState): void;
  onError(error: KartError): void;
  onResult(result: KartResult): void;
}

export interface KartHandle {
  restart(): void;
  setPaused(paused: boolean): void;
  setMuted(muted: boolean): void;
  setTouch(touch: TouchControls): void;
  perf(): KartPerf;
  dispose(): void;
}

const ticksToMs = (t: number) => Math.round((t * 1000) / SIM_HZ);
const driftLevel = (charge: number): 0 | 1 | 2 => (charge >= 1.4 ? 2 : charge >= 0.7 ? 1 : 0);

export function formatRaceTime(ms: number): string {
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const c = Math.floor((ms % 1000) / 10);
  return `${m}:${String(s).padStart(2, "0")}.${String(c).padStart(2, "0")}`;
}

function hasWebGL2(): boolean {
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
}

export function mountKart(container: HTMLElement, opts: KartMountOptions): KartHandle | null {
  if (!hasWebGL2()) {
    opts.onError("webgl");
    return null;
  }
  const def = getTrack(opts.trackId) ?? TRACKS[0]!;
  const lowPower = matchMedia("(pointer: coarse)").matches || Math.min(screen.width, screen.height) < 700;

  const renderer = new THREE.WebGLRenderer({ antialias: !lowPower, powerPreference: "high-performance" });
  let pixelRatio = Math.min(devicePixelRatio, lowPower ? 1.5 : 2);
  renderer.setPixelRatio(pixelRatio);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = !lowPower;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // Compteurs cumulés sur toute la frame, passes de post-traitement comprises.
  renderer.info.autoReset = false;
  renderer.domElement.style.display = "block";
  renderer.domElement.style.touchAction = "none";
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 900);
  const controls = createControls(container);
  const audio = createAudio();

  const newRace = () => createRace(def, { karts: DRIVERS.length, finishWhen: [PLAYER], items: true, seed: Math.floor(Math.random() * 2 ** 31) });
  let race: Race = newRace();
  let items: ItemsVisual | null = null;
  let assets: KartAssets | null = null;
  let trackVisual: ReturnType<typeof buildTrackVisual> | null = null;
  let world: ReturnType<typeof buildWorld> | null = null;
  let karts: KartVisual[] = [];
  let disposed = false;

  // Bloom réservé aux appareils puissants ; coupé si le framerate ne tient pas.
  let composer: EffectComposer | null = null;
  if (!lowPower) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.85, 0.45, 1.0));
    composer.addPass(new OutputPass());
  }

  const start = (a: KartAssets) => {
    assets = a;
    trackVisual = buildTrackVisual(race.track, { asphalt: a.asphalt, modelPillars: !!a.props?.getObjectByName("kenney_city_roads") });
    scene.add(trackVisual.group);
    world =
      def.theme.style === "day"
        ? buildCoastWorld(scene, race.track, { shadows: !lowPower, props: a.props, lite: lowPower })
        : buildWorld(scene, race.track, { shadows: !lowPower, props: a.props, ground: a.ground, lite: lowPower });
    items = buildItemsVisual(scene, race, a.items);
    karts = DRIVERS.map((d, i) => {
      // La scène du pack porte le nom du premier kart : on cherche parmi ses enfants directs.
      const model = a.karts?.children.find((c) => c.name === d.model);
      const figure = a.characters[d.pilot];
      const pilot = figure ? { model: figure, seated: d.seated } : null;
      const v =
        i === PLAYER && a.atomic && model
          ? buildAtomicKart(a.atomic, model, d.color, pilot)
          : model
            ? buildModelKart(model, d.color, pilot)
            : buildKart(d.color);
      scene.add(v.group);
      return v;
    });
    renderer.compile(scene, camera);
    last = performance.now();
    raf = requestAnimationFrame(frame);
    opts.sdk.analytics.track({ type: "game_started", game: "kart-universe", track: def.id });
  };

  // Positions du tick précédent : le rendu interpole entre deux ticks de simulation.
  let prev = race.karts.map((k) => ({ x: k.x, y: k.y, z: k.z, fx: k.fx, fz: k.fz }));
  let lastInput: KartInput = { throttle: 0, steer: 0, drift: false, item: false };
  let paused = false;
  let acc = 0;
  let elapsed = 0;
  let lastBeep = -1;
  let announcementId = 0;
  let announcement: KartAnnouncement | null = null;
  let lastLapMs: number | null = null;
  let resultSent = false;
  const announce = (title: string, message: string) => {
    announcement = { id: ++announcementId, title, message };
  };

  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  let snap = true;

  const placeOf = () => race.standings().indexOf(PLAYER) + 1;

  const stepRace = () => {
    prev = race.karts.map((k) => ({ x: k.x, y: k.y, z: k.z, fx: k.fx, fz: k.fz }));
    lastInput = controls.sample(STEP);
    if (opts.autopilot) lastInput = aiInput(race, PLAYER, AI_PROFILES[AI_PROFILES.length - 1]!);
    const inputs = race.karts.map((_, i) => (i === PLAYER ? lastInput : aiInput(race, i, AI_PROFILES[i - 1]!)));
    race.step(inputs);
    for (const e of race.takeEvents()) {
      if (e.type === "hit" && e.by === PLAYER && e.kart !== PLAYER && !e.blocked) {
        announce("Cible touchée", `${DRIVERS[e.kart]!.name} touché par votre ${e.item === "mine" ? "mine" : "drone"}.`);
        continue;
      }
      if (e.kart !== PLAYER) continue;
      if (e.type === "item") {
        audio.item(e.action);
        if (e.action === "pickup") announce("", `Objet : ${ITEM_NAMES[e.item]}.`);
      } else if (e.type === "hit") {
        audio.hit(e.blocked);
        const what = e.item === "mine" ? "une mine" : "un drone";
        if (e.blocked) announce("Bloqué !", `Votre bouclier a arrêté ${what} de ${DRIVERS[e.by]!.name}.`);
        else announce("Touché !", `Touché par ${what} de ${DRIVERS[e.by]!.name}.`);
      } else if (e.type === "boost") audio.boost();
      else if (e.type === "wall") audio.wall(e.impact);
      else if (e.type === "lap") {
        lastLapMs = ticksToMs(e.lapTicks);
        audio.lap();
        const next = e.lap + 1;
        if (next <= def.laps) {
          const place = placeOf();
          announce(
            next === def.laps ? "Dernier tour" : `Tour ${next}`,
            `Tour ${e.lap} en ${formatRaceTime(lastLapMs)}. ${next === def.laps ? "Dernier tour" : `Tour ${next} sur ${def.laps}`}, ${place}e sur ${DRIVERS.length}.`,
          );
        }
      } else if (e.type === "finish") {
        const ms = ticksToMs(e.ticks);
        announce(e.place === 1 ? "Victoire !" : `${e.place}e`, `Arrivée : ${e.place}e sur ${DRIVERS.length} en ${formatRaceTime(ms)}.`);
      }
    }
    if (race.phase === "racing" && race.tick === COUNTDOWN_TICKS) announce("Partez !", "Partez !");
  };

  let lastEmitted = "";
  const emit = () => {
    const k = race.karts[PLAYER]!;
    const countdown = race.phase === "countdown" ? Math.ceil((COUNTDOWN_TICKS - race.tick) / SIM_HZ) : 0;
    const raceTicks = Math.max(0, (k.finishTick ?? race.tick) - COUNTDOWN_TICKS);
    const p = race.track;
    const along = k.fx * p.tx[k.trackIndex]! + k.fz * p.tz[k.trackIndex]!;
    const state: KartState = {
      phase: race.phase,
      trackName: def.name,
      countdown,
      lap: Math.max(1, Math.min(k.lap, def.laps)),
      laps: def.laps,
      place: placeOf(),
      karts: DRIVERS.length,
      // Arrondi au dixième pour limiter les rendus React.
      raceMs: Math.floor(ticksToMs(raceTicks) / 100) * 100,
      lastLapMs,
      bestLapMs: k.bestLapTicks === null ? null : ticksToMs(k.bestLapTicks),
      speedKmh: Math.round(Math.abs(k.speed) * 3.6),
      boosting: k.boostTicks > 0,
      driftLevel: k.drifting !== 0 ? driftLevel(k.driftCharge) : 0,
      wrongWay: race.phase === "racing" && along < -0.4 && Math.abs(k.speed) > 3,
      standings: race.standings().map((i) => ({ name: DRIVERS[i]!.name, color: DRIVERS[i]!.color, player: i === PLAYER })),
      announcement,
      item: k.item ? { kind: k.item, name: ITEM_NAMES[k.item], ready: k.itemRoll === 0 } : null,
      shielded: k.shieldTicks > 0,
      spinning: k.spinTicks > 0,
    };
    const key = JSON.stringify(state);
    if (key !== lastEmitted) {
      lastEmitted = key;
      opts.onState(state);
    }
    if (race.phase === "finished" && !resultSent && k.finishTick !== null) {
      resultSent = true;
      opts.sdk.analytics.track({ type: "game_finished", game: "kart-universe", track: def.id, durationMs: ticksToMs(raceTicks) });
      opts.onResult({ place: placeOf(), karts: DRIVERS.length, raceMs: ticksToMs(raceTicks), bestLapMs: ticksToMs(k.bestLapTicks ?? raceTicks) });
    }
  };

  /** Dessous du tablier le plus bas au-dessus de (x, z), plus haut que le kart d'au moins 1 m ; Infinity s'il n'y en a pas. */
  let ceilingBlend = 0;
  const deckAbove = (x: number, z: number, groundY: number, s: number) => {
    const t = race.track;
    // Seul un autre tronçon fait plafond : la rampe que le kart vient de descendre n'est pas un pont au-dessus de lui.
    const reach = t.halfWidth + 1.5;
    let best = Infinity;
    for (let j = 0; j < t.count; j += 2) {
      const under = t.y[j]! - 0.9;
      if (under < groundY + 1 || under >= best) continue;
      const ds = Math.abs(t.s[j]! - s);
      if (Math.min(ds, t.length - ds) < 40) continue;
      const dx = t.x[j]! - x;
      const dz = t.z[j]! - z;
      if (dx * dx + dz * dz < reach * reach) best = under;
    }
    return best;
  };

  const updateCamera = (dt: number) => {
    const k = race.karts[PLAYER]!;
    const v = karts[PLAYER]!.group;
    const f = new THREE.Vector3(k.fx, 0, k.fz);
    // En portrait, recul et champ plus larges : le kart ne doit pas masquer la piste.
    const portrait = camera.aspect < 1;
    let back = portrait ? 9.5 : 7.2;
    let height = portrait ? 4.6 : 3.6;
    // Sous un pont, la caméra passe sous le tablier et se rapproche du kart au lieu de le traverser.
    const ceiling = Math.min(deckAbove(v.position.x, v.position.z, k.y, k.s), deckAbove(v.position.x - f.x * back, v.position.z - f.z * back, k.y, k.s));
    if (ceiling < Infinity) {
      height = Math.max(1.2, Math.min(height, ceiling - k.y - 0.6));
      back = Math.min(back, 5.2);
    }
    ceilingBlend += ((ceiling < Infinity ? 1 : 0) - ceilingBlend) * (1 - Math.exp(-dt * 5));
    const pos = v.position.clone().addScaledVector(f, -back).add(new THREE.Vector3(0, height, 0));
    const look = v.position.clone().addScaledVector(f, 6).add(new THREE.Vector3(0, 1.3 - ceilingBlend * 0.5, 0));
    const t = snap ? 1 : 1 - Math.exp(-dt * 6);
    snap = false;
    camPos.lerp(pos, t);
    camLook.lerp(look, t);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    if (!opts.reducedMotion) {
      const fov = (portrait ? 78 : 62) + (k.boostTicks > 0 ? 8 : 0) + Math.min(6, Math.abs(k.speed) * 0.15);
      camera.fov = THREE.MathUtils.lerp(camera.fov, fov, 1 - Math.exp(-dt * 4));
      camera.updateProjectionMatrix();
    }
  };

  const resize = () => {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    composer?.setSize(w, h);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    camera.aspect = w / h;
    camera.fov = camera.aspect < 1 ? 78 : 62;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  let raf = 0;
  let last = performance.now();
  let perfFrames = 0;
  let perfTime = 0;
  let slowWindows = 0;
  let perfSample: KartPerf = { fps: 0, drawCalls: 0, triangles: 0, pixelRatio, bloom: !!composer };

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (controls.consumePause()) paused = !paused;
    if (paused) return;
    elapsed += dt;
    acc += dt;
    while (acc >= STEP) {
      stepRace();
      acc -= STEP;
    }

    if (race.phase === "countdown") {
      const n = Math.ceil((COUNTDOWN_TICKS - race.tick) / SIM_HZ);
      if (n !== lastBeep && n <= 3) {
        lastBeep = n;
        audio.beep(false);
      }
    } else if (lastBeep !== 0) {
      lastBeep = 0;
      audio.beep(true);
    }

    const alpha = acc / STEP;
    race.karts.forEach((k, i) => {
      const p = prev[i]!;
      const g = karts[i]!.group;
      g.position.set(p.x + (k.x - p.x) * alpha, p.y + (k.y - p.y) * alpha, p.z + (k.z - p.z) * alpha);
      // Tête-à-queue : deux tours complets sur la durée de l'impact, purement visuels.
      const spin = k.spinTicks > 0 && !opts.reducedMotion ? ((SPIN_TICKS - k.spinTicks) / SPIN_TICKS) * Math.PI * 4 : 0;
      g.rotation.order = "YXZ";
      g.rotation.y = Math.atan2(p.fx + (k.fx - p.fx) * alpha, p.fz + (k.fz - p.fz) * alpha) + spin;
      // Rampes du viaduc : le kart suit la pente de la chaussée dans son sens de marche.
      const t = race.track;
      const next = (k.trackIndex + 3) % t.count;
      const slope = (t.y[next]! - t.y[k.trackIndex]!) / 3;
      const along = k.fx * t.tx[k.trackIndex]! + k.fz * t.tz[k.trackIndex]!;
      g.rotation.x = -Math.atan(slope * Math.sign(along || 1));
      karts[i]!.animate({
        speed: k.speed,
        steer: i === PLAYER ? lastInput.steer / STEER_STEPS : 0,
        drifting: k.drifting,
        driftLevel: driftLevel(k.driftCharge),
        boosting: k.boostTicks > 0,
        dt,
      });
    });

    const player = race.karts[PLAYER]!;
    audio.engine(player.speed, race.phase !== "finished");
    trackVisual!.update(opts.reducedMotion ? 0 : elapsed);
    items?.update(race, opts.reducedMotion ? 0 : elapsed, karts.map((v) => v.group.position));
    world!.update(opts.reducedMotion ? 0 : elapsed, karts[PLAYER]!.group.position);
    updateCamera(dt);
    renderer.info.reset();
    if (composer) composer.render(dt);
    else renderer.render(scene, camera);
    emit();

    perfFrames++;
    perfTime += dt;
    if (perfTime >= 1) {
      const fps = perfFrames / perfTime;
      perfSample = { fps: Math.round(fps), drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles, pixelRatio, bloom: !!composer };
      slowWindows = fps < 45 ? slowWindows + 1 : 0;
      if (slowWindows >= 2) {
        // Dégradation progressive : bloom d'abord, puis résolution.
        if (composer) {
          composer.dispose();
          composer = null;
        } else if (pixelRatio > 1) {
          pixelRatio = Math.max(1, pixelRatio - 0.25);
          renderer.setPixelRatio(pixelRatio);
          resize();
        }
        slowWindows = 0;
      }
      perfFrames = 0;
      perfTime = 0;
    }
  };

  loadKartAssets(opts.assetBase, {
    anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
    lite: lowPower,
    characters: DRIVERS.map((d) => d.pilot),
    style: def.theme.style ?? "neon",
  }).then((a) => {
    if (disposed) a.dispose();
    else start(a);
  });

  return {
    restart() {
      race = newRace();
      prev = race.karts.map((k) => ({ x: k.x, y: k.y, z: k.z, fx: k.fx, fz: k.fz }));
      acc = 0;
      lastBeep = -1;
      lastLapMs = null;
      announcement = null;
      resultSent = false;
      snap = true;
      controls.reset();
      opts.sdk.analytics.track({ type: "game_started", game: "kart-universe", track: def.id });
    },
    setPaused(p) {
      paused = p;
      if (!p) last = performance.now();
    },
    setMuted(m) {
      audio.muted = m;
    },
    setTouch(t) {
      controls.setTouch(t);
    },
    perf: () => perfSample,
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      audio.dispose();
      trackVisual?.dispose();
      world?.dispose();
      items?.dispose();
      for (const k of karts) k.dispose();
      assets?.dispose();
      composer?.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
