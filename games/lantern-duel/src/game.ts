import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { cpuInput, createCpu, dummyInput, type Difficulty, type Dummy } from "./ai";
import { buildAvatar } from "./avatar";
import { buildHall } from "./hall";
import { createSky } from "./sky";
import { attachProps, makeThrown, settleProps, type Hanging, type PropModel } from "./props";
import { applyGaze, createGaze, mixamoName, retargetToMixamo, type Gaze } from "./rig";
import { FIGHTERS, ofName, type FighterId } from "./fighters";
import { HASH_EVERY, Lockstep, stateHash, type DuelLink } from "./netplay";
import { STAGES, type StageId } from "./stages";
import { ANNOUNCER, VOICES, voiceFiles } from "./voices";
import { Btn, FPS, GUARD_MAX, INTRO_FIRST, METER_MAX, ROUNDS_TO_WIN, STAGE_HALF, STUN_MAX, TAUNT_FRAMES, createMatch, stepMatch, timerSeconds, type Fighter, type Match, type MatchEvent, type MatchPhase, type RoundResult } from "./sim";

export type DuelMode = "cpu" | "versus" | "training";

export interface DuelFighterView {
  id: FighterId;
  name: string;
  hp: number;
  max: number;
  meter: number;
  rounds: number;
  /** Jauges en pourcentage : étourdissement (pleine, il titube) et garde (vide, elle se brise). */
  stun: number;
  guard: number;
  status: "dizzy" | "broken" | null;
}

export interface DuelState {
  phase: "loading" | MatchPhase;
  loaded: number;
  round: number;
  timer: number;
  fighters: [DuelFighterView, DuelFighterView];
  /** Annonce en cours : « Manche 1 », « Combattez ! », « K.-O. ! »… */
  banner: string | null;
  /** Dernière annonce à lire aux lecteurs d'écran. */
  announce: string;
  winner: 0 | 1 | null;
  /** Enchaînement en cours : nombre de coups et dégâts cumulés. */
  combo: { who: 0 | 1; hits: number; damage: number } | null;
  /** En ligne : le combat attend les entrées de l'adversaire depuis plus d'un instant. */
  waiting: boolean;
  /** Manches jouées et leur issue. */
  results: RoundResult[];
  /** Entraînement : données du dernier coup porté par le joueur 1. */
  frames: { move: string; startup: number; damage: number; blocked: boolean; advantage: number | null; note: "knockdown" | "dizzy" | "broken" | null } | null;
  /** Entraînement : dernières entrées du joueur 1, de la plus récente à la plus ancienne (direction en notation du pavé, vue de face). */
  inputs: { dir: number; buttons: string; frames: number }[];
  /** Entraînement : enregistrement du partenaire et durée enregistrée, en secondes. */
  recorder: { mode: "idle" | "recording" | "playing"; seconds: number };
}

export interface DuelOptions {
  assetBase: string;
  p1: FighterId;
  p2: FighterId;
  stage?: StageId;
  mode: DuelMode;
  difficulty: Difficulty;
  /** Entraînement : comportement du second combattant. */
  dummy?: Dummy;
  reducedMotion: boolean;
  /** Commandes tactiles à l'écran : la scène se cadre plus serrée et plus haut. */
  touch?: boolean;
  /** Duel en ligne : les entrées des deux sièges passent par le réseau, image par image. */
  link?: DuelLink;
  onState(state: DuelState): void;
  onError(error: "webgl" | "assets"): void;
}

export interface DuelHandle {
  setPaused(paused: boolean): void;
  setMuted(muted: boolean): void;
  /** Boutons tactiles du joueur 1 (masque de `Btn`). */
  setTouch(mask: number): void;
  rematch(): void;
  /** Entraînement : les commandes du joueur 1 pilotent le partenaire et sont enregistrées (dix secondes au plus), ou l'enregistrement s'arrête. */
  toggleRecording(): void;
  /** Entraînement : le partenaire rejoue l'enregistrement en boucle, ou s'arrête. */
  togglePlayback(): void;
  dispose(): void;
}

const KEYS_P1: Record<string, number> = { z: Btn.up, w: Btn.up, q: Btn.left, a: Btn.left, s: Btn.down, d: Btn.right, j: Btn.light, k: Btn.heavy, l: Btn.special, u: Btn.tech, i: Btn.rise, o: Btn.guard, p: Btn.super, y: Btn.taunt, " ": Btn.up };
const KEYS_P2: Record<string, number> = { arrowup: Btn.up, arrowleft: Btn.left, arrowdown: Btn.down, arrowright: Btn.right, "1": Btn.light, "2": Btn.heavy, "3": Btn.special, "4": Btn.tech, "5": Btn.rise, "6": Btn.super, "0": Btn.guard, "7": Btn.taunt };
/** Demi-largeur du décor : bien plus large que l'arène pour ne jamais voir ses bords. */
const DECOR_HALF = 30;
/** Sol de l'arène, du fond (z = -3,5) jusque sous la caméra. */
const FLOOR_DEPTH = 18;
/** Part du clip d'attaque où le coup porte. */
const IMPACT = 0.4;
// Un coup de pied accroupi n'a pas de sens : le coup bas enchaîné garde alors son propre geste.
const KICK = /^(Kick_|Capoeira)/;
/** Gestes communs à tous : déplacements, coups reçus, garde, chutes. */
const SHARED_CLIPS = ["Walk_Loop", "Jump_Loop", "Hit_Head", "Hit_Chest", "Hit_Knockback", "Crouch_Idle_Loop", "Sword_Block", "Idle_Shield_Break", "Zombie_Idle_Loop", "Dash_Fwd", "Dash_Back", "LayToIdle", "Death01"];

export const hasWebGL2 = () => {
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
};

const range = (prefix: string, n: number, from = 0) => Array.from({ length: n }, (_, i) => `${prefix}${i + from}.ogg`);

/** Sons Kenney (CC0) : plusieurs prises par geste, tirées au hasard. */
const SFX = {
  light: range("kenney_impact_sounds_impact_punch_medium_00", 5),
  heavy: range("kenney_impact_sounds_impact_punch_heavy_00", 5),
  block: range("kenney_impact_sounds_impact_plank_medium_00", 3),
  fall: range("kenney_impact_sounds_impact_soft_heavy_00", 2),
  bell: ["kenney_impact_sounds_impact_bell_heavy_000.ogg"],
  chime: ["kenney_impact_sounds_impact_bell_heavy_001.ogg"],
  shatter: ["kenney_impact_sounds_impact_plate_heavy_000.ogg"],
  swing: range("kenney_rpg_audio_cloth_", 4, 1),
  grab: ["kenney_rpg_audio_cloth_belt.ogg"],
  shoot: ["kenney_rpg_audio_draw_knife_1.ogg"],
  stinger: ["kenney_music_jingles_jingles_hit_3.ogg"],
  win: ["kenney_music_jingles_jingles_nes_0.ogg"],
} as const;
type Sfx = keyof typeof SFX;

/**
 * Sons chargés seulement quand le son est actif ; tant qu'un fichier n'est pas décodé (ou si le navigateur ne lit pas l'OGG),
 * une tonalité synthétique le remplace. Le panoramique suit la position du coup sur la scène.
 */
function createAudio(base: string, extra: string[] = []) {
  let ctx: AudioContext | null = null;
  let out: AudioNode | null = null;
  let muted = false;
  let loading = false;
  const buffers = new Map<string, AudioBuffer>();
  const context = () => {
    if (!ctx) {
      ctx = new AudioContext();
      const master = ctx.createGain();
      master.gain.value = 0.8;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -10;
      master.connect(limiter).connect(ctx.destination);
      out = master;
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  };
  const prepare = () => {
    if (muted || loading) return;
    loading = true;
    const c = context();
    for (const file of new Set([...Object.values(SFX).flat(), ...extra]))
      fetch(`${base}/audio/${file}`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.statusText))))
        .then((data) => c.decodeAudioData(data))
        .then((buf) => void buffers.set(file, buf))
        .catch(() => {});
  };
  const tone = (freq: number, at: number, dur: number, gain = 0.08, type: OscillatorType = "triangle", slide = 1) => {
    const c = context();
    const t = c.currentTime + at;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out!);
    o.start(t);
    o.stop(t + dur);
  };
  /** Joue une prise de `name` ; renvoie faux si aucune n'est prête. */
  const play = (name: Sfx, { at = 0, gain = 1, rate = 1, x = 0 } = {}) => {
    const takes = SFX[name];
    const buf = buffers.get(takes[Math.floor(Math.random() * takes.length)]!);
    if (!buf) return false;
    const c = context();
    const src = c.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate * (0.95 + Math.random() * 0.1);
    const g = c.createGain();
    g.gain.value = gain;
    const pan = c.createStereoPanner();
    pan.pan.value = THREE.MathUtils.clamp(x / 7, -0.8, 0.8);
    src.connect(g).connect(pan).connect(out!);
    src.start(c.currentTime + at);
    return true;
  };
  /** Voix d'un combattant : une seule à la fois, la nouvelle coupe la précédente. */
  const voices: (AudioBufferSourceNode | null)[] = [null, null];
  const say = (who: 0 | 1 | null, takes: string[], { gain = 1, rate = 1, x = 0, at = 0 } = {}) => {
    if (muted || !takes.length) return;
    prepare();
    const buf = buffers.get(takes[Math.floor(Math.random() * takes.length)]!);
    if (!buf) return;
    const c = context();
    const src = c.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate * (who === null ? 1 : 0.97 + Math.random() * 0.06);
    const g = c.createGain();
    g.gain.value = gain;
    const pan = c.createStereoPanner();
    pan.pan.value = THREE.MathUtils.clamp(x / 7, -0.8, 0.8);
    src.connect(g).connect(pan).connect(out!);
    if (who !== null) {
      voices[who]?.stop();
      voices[who] = src;
      src.onended = () => voices[who] === src && (voices[who] = null);
    }
    src.start(c.currentTime + at);
  };
  const sfx = (name: Sfx, fallback: () => void, o?: Parameters<typeof play>[1]) => {
    if (muted) return;
    prepare();
    if (!play(name, o)) fallback();
  };
  return {
    set muted(m: boolean) {
      muted = m;
      if (!m) prepare();
    },
    prepare,
    voice: (who: 0 | 1, takes: string[], o?: { gain?: number; rate?: number; x?: number }) => say(who, takes, o),
    announcer: (file: string, at = 0) => say(null, [file], { gain: 0.9, at }),
    swing: () => sfx("swing", () => tone(420, 0, 0.09, 0.03, "sine", 0.5), { gain: 0.5 }),
    grab: () => sfx("grab", () => tone(300, 0, 0.12, 0.04, "sine", 0.6), { gain: 0.8 }),
    hit: (heavy: boolean, x = 0) =>
      sfx(heavy ? "heavy" : "light", () => tone(heavy ? 120 : 190, 0, heavy ? 0.22 : 0.12, heavy ? 0.16 : 0.11, "square", 0.4), { x, gain: heavy ? 1 : 0.8 }),
    block: (x = 0) => sfx("block", () => tone(1500, 0, 0.07, 0.05, "square", 0.8), { x, gain: 0.7, rate: 1.15 }),
    guardBreak: (x = 0) => {
      sfx("shatter", () => tone(1500, 0, 0.2, 0.08, "square", 0.3), { x });
      if (!muted) play("heavy", { x, at: 0.02 });
    },
    shoot: () => sfx("shoot", () => tone(700, 0, 0.25, 0.05, "sine", 2), { gain: 0.8 }),
    bell: () => sfx("bell", () => [523, 784].forEach((f, i) => tone(f, i * 0.12, 0.6, 0.07, "sine")), { gain: 0.6 }),
    taunt: (x = 0) => sfx("chime", () => tone(520, 0, 0.45, 0.05, "triangle", 0.6), { x, gain: 0.5, rate: 0.75 }),
    dizzy: () => sfx("chime", () => tone(880, 0, 0.5, 0.05, "sine", 1.5), { gain: 0.5, rate: 1.4 }),
    /** K.-O. : coup appuyé, fanfare, puis la chute ; au temps écoulé, la cloche seule. */
    ko: (x: number | null) => {
      if (x === null) return sfx("bell", () => tone(523, 0, 0.8, 0.07, "sine"), { gain: 0.7, rate: 0.9 });
      sfx("heavy", () => tone(90, 0, 0.9, 0.18, "sawtooth", 0.3), { x, rate: 0.8 });
      if (muted) return;
      play("stinger", { gain: 0.7 });
      play("fall", { x, at: 0.55, gain: 0.9, rate: 0.85 });
    },
    win: () => sfx("win", () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.14, 0.5)), { gain: 0.7 }),
    dispose: () => void ctx?.close(),
  };
}

/** Bassin et jambes, sur un squelette Mixamo ou Quaternius : la partie du corps que l'accroupi impose. */
const LOWER = new Set(["Hips", "LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase", "RightUpLeg", "RightLeg", "RightFoot", "RightToeBase", "pelvis", "thigh_l", "calf_l", "foot_l", "ball_l", "thigh_r", "calf_r", "foot_r", "ball_r"]);

/** Variante accroupie d'un geste (`Crouch:<clip>`) : le haut du corps du geste sur les jambes figées de l'accroupi. */
function crouched(upper: THREE.AnimationClip, crouch: THREE.AnimationClip): THREE.AnimationClip {
  const bone = (t: THREE.KeyframeTrack) => mixamoName(t.name.replace(/\.(quaternion|position|scale)$/, ""));
  const legs = crouch.tracks
    .filter((t) => LOWER.has(bone(t)))
    .map((t) => {
      const Track = t.constructor as new (name: string, times: number[], values: number[]) => THREE.KeyframeTrack;
      return new Track(t.name, [0], Array.from(t.values.slice(0, t.getValueSize())));
    });
  return new THREE.AnimationClip(`Crouch:${upper.name}`, upper.duration, [...upper.tracks.filter((t) => !LOWER.has(bone(t))), ...legs]);
}

/** Ajoute les variantes accroupies des gestes utilisés par les coups bas et la garde basse. */
function withCrouch(clips: THREE.AnimationClip[], names: string[]): THREE.AnimationClip[] {
  const crouch = clips.find((c) => c.name === "Crouch_Idle_Loop");
  if (!crouch) return clips;
  const extra = [...new Set(names)].flatMap((n) => {
    const c = clips.find((x) => x.name === n);
    return c ? [crouched(c, crouch)] : [];
  });
  return [...clips, ...extra];
}

/** Clips adaptés à un corps : sur place (la simulation déplace), bassin à la hauteur de ce corps. */
function retarget(clips: THREE.AnimationClip[], from: THREE.Vector3, to: THREE.Vector3) {
  const k = to.z / (from.z || 1);
  return clips.map((clip) => {
    const c = clip.clone();
    c.tracks = c.tracks.filter((t) => t.name !== "root.position");
    for (const t of c.tracks) {
      if (t.name !== "pelvis.position") continue;
      const v = t.values;
      for (let i = 0; i < v.length; i += 3) {
        v[i] = to.x;
        v[i + 1] = to.y;
        v[i + 2] = v[i + 2]! * k;
      }
    }
    return c;
  });
}

type View = {
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Record<string, THREE.AnimationAction>;
  /** Seconde instance d'un clip, pour fondre un coup dans le même geste rejoué. */
  twins: Record<string, THREE.AnimationAction>;
  playing: THREE.AnimationAction | null;
  current: string;
  key: string;
  /** Position à l'image de simulation précédente, pour interpoler l'affichage entre deux images. */
  px: number;
  py: number;
  yaw: number;
  /** Cou et tête tournés vers l'adversaire. */
  gaze: Gaze;
  gazeWeight: number;
  hanging: Hanging;
};

const _gt = new THREE.Vector3();

export function mountDuel(container: HTMLElement, opts: DuelOptions): DuelHandle | null {
  if (!hasWebGL2()) {
    opts.onError("webgl");
    return null;
  }
  const lowPower = matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 820;
  const renderer = new THREE.WebGLRenderer({ antialias: !lowPower, powerPreference: "high-performance" });
  // Résolution adaptative : sous 40 images/s, moins de pixels ; elle remonte quand la machine suit.
  const maxRatio = Math.min(devicePixelRatio, lowPower ? 1.25 : 2);
  let ratio = maxRatio;
  renderer.setPixelRatio(ratio);
  const pace = { frames: 0, time: 0, good: 0 };
  const adaptResolution = (elapsed: number) => {
    // Onglet masqué ou pause du navigateur : la mesure ne vaut rien.
    if (elapsed > 2) return;
    pace.frames++;
    pace.time += elapsed;
    if (pace.time < 1) return;
    const fps = pace.frames / pace.time;
    pace.frames = pace.time = 0;
    pace.good = fps > 57 ? pace.good + 1 : 0;
    // Au plancher de résolution, les ombres de la lune partent : leur carte ne dépend pas de la taille de l'écran.
    if (ratio === 0.4 && fps < 25 && moon.castShadow) moon.castShadow = false;
    const next = fps < 40 ? Math.max(0.4, ratio * 0.75) : pace.good >= 3 ? Math.min(maxRatio, ratio * 1.2) : ratio;
    if (next === ratio) return;
    ratio = next;
    pace.good = 0;
    renderer.setPixelRatio(ratio);
    resize();
  };
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = !lowPower;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // Taille d'affichage fixée par le CSS : sans elle, un écran à densité 2 montrerait le canvas deux fois trop grand, rogné.
  Object.assign(renderer.domElement.style, { display: "block", width: "100%", height: "100%" });
  container.appendChild(renderer.domElement);
  renderer.domElement.setAttribute("aria-hidden", "true");

  const stage = STAGES[opts.stage ?? "dojo"];
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(stage.sky);
  scene.fog = new THREE.Fog(stage.dome?.horizon ?? stage.sky, 14, 40);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 80);
  const voiceOf = [opts.p1, opts.p2].map((id) => ({ ...FIGHTERS[id].voice, set: VOICES[FIGHTERS[id].voice.id] }));
  const audio = createAudio(opts.assetBase, [...voiceOf.flatMap((v) => voiceFiles(v.set)), ...(opts.mode === "training" ? [] : Object.values(ANNOUNCER).flat())]);
  /** Cri d'un combattant à sa hauteur ; `chance` pour ne pas crier à chaque coup rapide. */
  const shout = (who: 0 | 1, pick: (v: (typeof voiceOf)[number]["set"]) => string[], { chance = 1, gain = 1, rate = 1 } = {}) => {
    if (Math.random() > chance) return;
    const v = voiceOf[who]!;
    audio.voice(who, pick(v.set), { gain, rate: v.pitch * rate, x: match.f[who].x });
  };
  const announcer = (file: string, at = 0) => !match.training && audio.announcer(file, at);
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(d: T) => (disposables.push(d), d);
  if (stage.dome) {
    const sky = createSky(stage.dome);
    keep(sky.geometry);
    keep(sky.material as THREE.Material);
    scene.add(sky);
  }

  // Lumières : lune ou couchant, lanternes chaudes.
  scene.add(new THREE.HemisphereLight(stage.light.sky, stage.light.ground, 1.1));
  const moon = new THREE.DirectionalLight(stage.light.moon, 1.6);
  moon.position.set(-6, 12, 8);
  scene.add(moon.target);
  moon.castShadow = !lowPower;
  moon.shadow.mapSize.set(1024, 1024);
  Object.assign(moon.shadow.camera, { left: -10, right: 10, top: 6, bottom: -3, near: 1, far: 30 });
  scene.add(moon);
  const warm = new THREE.PointLight(stage.light.warm, stage.light.warmIntensity, 14, 1.6);
  warm.position.set(0, 3.6, -1.5);
  scene.add(warm);

  // Sols Poly Haven : couleur, relief et rugosité, répétés au mètre près.
  const texLoader = new THREE.TextureLoader();
  const pbr = (id: string, w: number, h: number, tile = 2.5, flat = false) => {
    const load = (suffix: string, srgb = false) => {
      const t = keep(texLoader.load(`${opts.assetBase}/textures/${id}_${suffix}.webp`));
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(w / tile, h / tile);
      t.anisotropy = lowPower ? 1 : 4;
      return t;
    };
    // Mobile modeste : la couleur seule, sans relief ni rugosité (deux tiers du poids en moins).
    if (lowPower || flat) return keep(new THREE.MeshStandardMaterial({ map: load("diff", true), roughness: 0.8 }));
    return keep(new THREE.MeshStandardMaterial({ map: load("diff", true), normalMap: load("nor"), roughnessMap: load("rough") }));
  };
  // Le décor déborde largement de l'arène et le sol file sous la caméra : jamais de vide, même contre un mur.
  if (!stage.hall) {
    const floor = new THREE.Mesh(keep(new THREE.BoxGeometry(DECOR_HALF * 2, 0.4, FLOOR_DEPTH)), pbr(stage.floor, DECOR_HALF * 2, FLOOR_DEPTH, stage.floor === stage.ground ? 2.5 : 3));
    floor.position.set(0, -0.2, FLOOR_DEPTH / 2 - 3.5);
    floor.receiveShadow = true;
    scene.add(floor);
  }
  // Murets de pierre en fond : peu visibles, la couleur suffit.
  for (const [x, z, len] of stage.walls ?? []) {
    const wall = new THREE.Mesh(keep(new THREE.BoxGeometry(len, 0.8, 0.5)), pbr("japanese_stone_wall", len, 0.8, 2, true));
    wall.position.set(x, 0.4, z);
    wall.castShadow = wall.receiveShadow = !lowPower;
    scene.add(wall);
  }
  const groundMat = pbr(stage.ground, DECOR_HALF * 2, 40, 4);
  groundMat.color.set("#8a8090");
  const gravel = new THREE.Mesh(keep(new THREE.PlaneGeometry(DECOR_HALF * 2, 40).rotateX(-Math.PI / 2)), groundMat);
  gravel.position.set(0, -0.5, 24);
  gravel.receiveShadow = true;
  scene.add(gravel);
  // En extérieur, le sol file jusqu'au décor du fond.
  if (!stage.wall) {
    const back = new THREE.Mesh(keep(new THREE.PlaneGeometry(DECOR_HALF * 3, 40).rotateX(-Math.PI / 2)), pbr(stage.ground, DECOR_HALF * 3, 40, 4));
    back.position.set(0, -0.01, -23.5);
    back.receiveShadow = true;
    scene.add(back);
  }
  // Bornes de l'arène : un liseré clair au sol à chaque extrémité.
  const edgeMat = keep(new THREE.MeshBasicMaterial({ color: "#ffb46b", transparent: true, opacity: 0.35 }));
  for (const x of [-STAGE_HALF - 0.5, STAGE_HALF + 0.5]) {
    const edge = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.08, 6).rotateX(-Math.PI / 2)), edgeMat);
    edge.position.set(x, 0.01, 0);
    scene.add(edge);
  }

  const starsGeo = keep(new THREE.BufferGeometry());
  const starPos = new Float32Array(600 * 3);
  for (let i = 0; i < 600; i++) starPos.set([(Math.random() - 0.5) * 80, 6 + Math.random() * 20, -20 - Math.random() * 10], i * 3);
  starsGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  scene.add(new THREE.Points(starsGeo, keep(new THREE.PointsMaterial({ color: "#ffffff", size: 0.08, fog: false }))));

  // Pétales qui tombent devant le mur.
  const petalCount = opts.reducedMotion || stage.hall ? 0 : 160;
  const petalGeo = keep(new THREE.BufferGeometry());
  const petalPos = new Float32Array(petalCount * 3);
  for (let i = 0; i < petalCount; i++) petalPos.set([(Math.random() - 0.5) * 36, Math.random() * 7, -2.5 + Math.random() * 5], i * 3);
  petalGeo.setAttribute("position", new THREE.BufferAttribute(petalPos, 3));
  const petals = new THREE.Points(petalGeo, keep(new THREE.PointsMaterial({ color: "#ffb3d1", size: 0.09 })));
  scene.add(petals);

  // Étincelles d'impact : un petit nuage de points qui s'écarte et s'éteint.
  const sparks: { points: THREE.Points; vel: Float32Array; life: number }[] = [];
  const spark = (x: number, y: number, color: string, n: number) => {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3);
    const vel = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos.set([x, y, 0.3], i * 3);
      const a = Math.random() * Math.PI * 2;
      const s = 2 + Math.random() * 4;
      vel.set([Math.cos(a) * s, Math.sin(a) * s, (Math.random() - 0.5) * 2], i * 3);
    }
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({ color, size: 0.12, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    scene.add(points);
    sparks.push({ points, vel, life: 0.35 });
  };

  // Effets : atlas 4×4 de sprites Kenney (flammes, étincelles, étoiles, magie, tourbillon, cercle, lumière, entaille, fumée).
  const T = { flame: [0, 1, 2, 3], spark: [4, 5, 6], star: [7, 8], magic: [9, 10], twirl: 11, circle: 12, light: 13, slash: 14, smoke: 15 } as const;
  const atlas = keep(new THREE.TextureLoader().load(`${opts.assetBase}/fx/duel_fx.webp`));
  atlas.colorSpace = THREE.SRGBColorSpace;
  const tiles = Array.from({ length: 16 }, (_, i) => {
    const t = keep(atlas.clone());
    t.repeat.set(0.25, 0.25);
    t.offset.set((i % 4) / 4, 0.75 - Math.floor(i / 4) / 4);
    return t;
  });
  const pick = <V>(list: readonly V[]) => list[Math.floor(Math.random() * list.length)]!;
  /** Réserve fixe de sprites additifs réutilisés : traînées, éclats, ondes de choc. */
  const puffs = Array.from({ length: lowPower ? 64 : 128 }, () => {
    const mat = keep(new THREE.SpriteMaterial({ map: tiles[0]!, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    const sprite = new THREE.Sprite(mat);
    sprite.visible = false;
    scene.add(sprite);
    return { sprite, mat, vx: 0, vy: 0, life: 0, max: 1, size: 1, grow: 1, spin: 0, alpha: 1 };
  });
  let nextPuff = 0;
  const puff = (tile: number, color: THREE.ColorRepresentation, x: number, y: number, size: number, life: number, o: { vx?: number; vy?: number; grow?: number; spin?: number; alpha?: number; z?: number } = {}) => {
    const p = puffs[nextPuff]!;
    nextPuff = (nextPuff + 1) % puffs.length;
    p.mat.map = tiles[tile]!;
    p.mat.color.set(color);
    p.mat.rotation = Math.random() * Math.PI * 2;
    p.sprite.position.set(x, y, o.z ?? 0.35);
    p.sprite.visible = true;
    Object.assign(p, { vx: o.vx ?? 0, vy: o.vy ?? 0, life, max: life, size, grow: o.grow ?? 1, spin: o.spin ?? 0, alpha: o.alpha ?? 1 });
  };
  const updatePuffs = (dt: number) => {
    for (const p of puffs) {
      if (!p.sprite.visible) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.sprite.visible = false;
        continue;
      }
      const k = 1 - p.life / p.max;
      p.sprite.position.x += p.vx * dt;
      p.sprite.position.y += p.vy * dt;
      p.sprite.scale.setScalar(p.size * (1 + (p.grow - 1) * k));
      p.mat.rotation += p.spin * dt;
      p.mat.opacity = p.alpha * (1 - k * k);
    }
  };
  /** Éclat d'impact : étoile, anneau et étincelles ; une entaille en plus sur les coups lourds. */
  const burst = (x: number, y: number, color: THREE.ColorRepresentation, heavy: boolean, blocked = false) => {
    if (blocked) {
      puff(T.circle, "#8fd3ff", x, y, 0.6, 0.22, { grow: 2 });
      return;
    }
    puff(pick(T.star), color, x, y, heavy ? 1.3 : 0.85, 0.16, { grow: 1.5 });
    puff(T.circle, color, x, y, 0.4, 0.26, { grow: heavy ? 4 : 2.8, alpha: 0.8 });
    if (heavy) puff(T.slash, "#ffffff", x, y, 1.6, 0.18, { grow: 1.2 });
    for (let i = 0; i < (heavy ? 6 : 3); i++) {
      const a = Math.random() * Math.PI * 2;
      puff(pick(T.spark), color, x, y, 0.35, 0.3, { vx: Math.cos(a) * 3, vy: Math.sin(a) * 3, grow: 0.3 });
    }
  };

  // Cœur des boules d'énergie : pelote de rubans lumineux, à la seule couleur du coup.
  let knot: THREE.Object3D | null = null;
  new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .loadAsync(`${opts.assetBase}/fx/duel_knot.glb`)
    .then((g) => {
      if (disposed) return;
      const box = new THREE.Box3().setFromObject(g.scene);
      const size = box.getSize(new THREE.Vector3());
      g.scene.position.copy(box.getCenter(new THREE.Vector3()).multiplyScalar(-1));
      g.scene.traverse((o) => o instanceof THREE.Mesh && keep(o.geometry));
      knot = new THREE.Group().add(g.scene);
      knot.scale.setScalar(1 / Math.max(size.x, size.y, size.z));
    })
    .catch(() => {});
  const knotMats = new Map<string, THREE.MeshBasicMaterial>();
  const knotMat = (color: string) => {
    let m = knotMats.get(color);
    if (!m) knotMats.set(color, (m = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(color).lerp(new THREE.Color("#ffffff"), 0.25), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }))));
    return m;
  };
  const glowMats = new Map<string, THREE.SpriteMaterial>();
  /** `variant` sépare les sprites qui tournent de ceux qui restent alignés (un matériau porte sa rotation). */
  const glowMat = (tile: number, color: string, variant = "") => {
    const key = `${tile}${color}${variant}`;
    let m = glowMats.get(key);
    if (!m) glowMats.set(key, (m = keep(new THREE.SpriteMaterial({ map: tiles[tile]!, color, opacity: 0.8, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }))));
    return m;
  };
  type Shot = { group: THREE.Group; core: THREE.Object3D | null; spin: boolean; glow: THREE.Sprite; glowSize: THREE.Vector2; flame: THREE.Sprite | null; ring: THREE.Sprite | null; color: string; kind: string; size: number; trail: number; x: number; y: number };
  const shots = new Map<object, Shot>();
  const boltGeo = keep(new THREE.CylinderGeometry(0.04, 0.04, 1, 6).rotateZ(Math.PI / 2));
  const boltMat = keep(new THREE.MeshBasicMaterial({ color: "#fff8e0" }));
  const makeShot = (kind: string, size: number, color: string, facing: number, model?: PropModel): Shot => {
    const group = new THREE.Group();
    let core: THREE.Object3D | null = null;
    const thrown = model && propScenes.get(model);
    if (thrown) {
      core = makeThrown(thrown, model, facing);
    } else if (kind === "bolt") {
      core = new THREE.Mesh(boltGeo, boltMat);
      core.scale.set(0.9, 1.4, 1.4);
    } else if (knot && kind !== "wave") {
      core = knot.clone(true);
      const mat = knotMat(color);
      core.traverse((o) => o instanceof THREE.Mesh && (o.material = mat));
      core.scale.multiplyScalar(size * (kind === "star" ? 1.1 : 1.45));
    }
    if (core) group.add(core);
    const glowTile = kind === "star" ? T.star[1] : kind === "wave" ? T.twirl : kind === "orb" ? T.magic[0] : T.light;
    const glow = new THREE.Sprite(glowMat(glowTile, color));
    const glowSize = new THREE.Vector2(size * (kind === "wave" ? 3.4 : kind === "bolt" ? 2.4 : 2.6), size * (kind === "wave" ? 1.4 : 2.6));
    group.add(glow);
    let flame: THREE.Sprite | null = null;
    if (kind === "fire") {
      // Matériau propre : la flamme est orientée selon le sens du tir.
      flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: tiles[T.flame[0]]!, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      flame.material.rotation = facing > 0 ? Math.PI / 2 : -Math.PI / 2;
      flame.scale.setScalar(size * 2.4);
      flame.position.x = -facing * size * 0.5;
      group.add(flame);
    }
    // Boule d'énergie : noyau blanc brûlant, anneau tournoyant et longue traînée de lumière.
    let ring: THREE.Sprite | null = null;
    if (kind === "fire" || kind === "orb") {
      const hot = new THREE.Sprite(glowMat(T.light, "#ffffff", "core"));
      hot.scale.setScalar(size * 1.3);
      hot.renderOrder = 2;
      group.add(hot);
      ring = new THREE.Sprite(glowMat(T.twirl, color, "ring"));
      ring.scale.setScalar(size * 2.1);
      group.add(ring);
      const tail = new THREE.Sprite(glowMat(T.light, color, "tail"));
      tail.scale.set(size * 5.5, size * 1.4, 1);
      tail.position.x = -facing * size * 2.2;
      group.add(tail);
    }
    scene.add(group);
    return { group, core, spin: model === "duel_shuriken", glow, glowSize, flame, ring, color, kind, size, trail: 0, x: 0, y: 0 };
  };

  // Formation de la boule entre les mains pendant la mise en route d'un tir d'énergie.
  const charges = ([0, 1] as const).map(() => {
    const glow = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: tiles[T.light]!, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
    const ring = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: tiles[T.twirl]!, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
    glow.visible = ring.visible = false;
    scene.add(glow, ring);
    return { glow, ring, pull: 0 };
  });
  const updateCharge = (i: 0 | 1, dt: number) => {
    const c = charges[i]!;
    const f = match.f[i];
    const mv = f.move ? f.def.moves[f.move] : null;
    const pj = mv?.projectile;
    // Parade tenue : anneau qui tourne devant le combattant tant qu'elle peut renvoyer un coup.
    const parrying = !!mv?.counter && f.state === "attack" && f.t >= mv.startup && f.t < mv.startup + mv.active;
    if (parrying) {
      c.glow.visible = c.ring.visible = true;
      const x = f.x + f.facing * 0.35;
      c.glow.material.color.set(f.def.color);
      c.glow.material.opacity = 0.35;
      c.glow.position.set(x, f.y + 1.1, 0.4);
      c.glow.scale.setScalar(1.4);
      c.ring.material.color.set("#fff3c4");
      c.ring.material.rotation -= dt * 10;
      c.ring.position.set(x, f.y + 1.1, 0.45);
      c.ring.scale.setScalar(1.6 + Math.sin(clock * 30) * 0.08);
      return;
    }
    const on = !!mv && !!pj && (pj.kind === "fire" || pj.kind === "orb") && f.t <= mv.startup;
    c.glow.visible = c.ring.visible = on;
    if (!on) return;
    const color = pj.color ?? f.def.color;
    const k = Math.min(1, f.t / Math.max(1, mv.startup));
    const x = f.x + f.facing * 0.6;
    const y = f.y + (pj.y ?? 1);
    const flicker = 1 + Math.sin(clock * 50) * 0.08;
    c.glow.material.color.set(color).lerp(new THREE.Color("#ffffff"), 0.3 + k * 0.4);
    c.glow.material.opacity = 0.4 + k * 0.6;
    c.glow.position.set(x, y, 0.4);
    c.glow.scale.setScalar(pj.size * (0.5 + 2.2 * k) * flicker);
    c.ring.material.color.set(color);
    c.ring.material.rotation -= dt * 14;
    c.ring.position.set(x, y, 0.45);
    c.ring.scale.setScalar(pj.size * (1.7 - 0.6 * k));
    // Étincelles aspirées vers le centre.
    c.pull -= dt;
    if (c.pull <= 0 && dt > 0) {
      c.pull = lowPower ? 0.05 : 0.025;
      const a = Math.random() * Math.PI * 2;
      const r = 0.9 + Math.random() * 0.5;
      puff(pick(T.spark), color, x + Math.cos(a) * r, y + Math.sin(a) * r, 0.3, 0.18, { vx: -Math.cos(a) * r * 5, vy: -Math.sin(a) * r * 5, grow: 0.4 });
    }
  };

  const views: (View | null)[] = [null, null];
  // Étoiles qui tournent au-dessus de la tête d'un combattant étourdi.
  const dizzyStars = [0, 1].map(() =>
    Array.from({ length: 4 }, () => {
      const star = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: tiles[T.star[0]]!, color: "#ffe066", transparent: true, depthWrite: false })));
      star.visible = false;
      star.scale.setScalar(0.7);
      scene.add(star);
      return star;
    }),
  );
  const _head = new THREE.Vector3();
  const updateDizzy = (i: 0 | 1) => {
    const f = match.f[i];
    const v = views[i];
    const on = !!v && f.state === "dizzy";
    for (const [k, star] of dizzyStars[i]!.entries()) {
      star.visible = on;
      if (!on) continue;
      const head = v.gaze.at(-1)?.bone;
      if (head) head.getWorldPosition(_head);
      else _head.set(f.x, f.y + 1.7, 0);
      const a = (opts.reducedMotion ? 0 : clock * 5) + (k * Math.PI * 2) / 4;
      star.position.set(_head.x + Math.cos(a) * 0.38, _head.y + 0.38 + Math.sin(a * 2) * 0.04, _head.z + Math.sin(a) * 0.38);
      star.material.rotation = a;
    }
  };
  let match: Match = createMatch(opts.p1, opts.p2, opts.mode === "training");
  const cpu = createCpu(opts.difficulty, 1 + Math.floor(Math.random() * 1e6));
  let loaded = 0;
  let ready = false;
  let paused = false;
  let disposed = false;
  let banner: string | null = null;
  let bannerUntil = 0;
  let announce = "";
  let combo: DuelState["combo"] = null;
  const lockstep = opts.link ? new Lockstep(opts.link) : null;
  let stalled = 0;
  let comboUntil = 0;
  let comboDamage = 0;
  let shake = 0;
  let clock = 0;

  const say = (text: string, seconds = 1.4) => {
    banner = text;
    bannerUntil = clock + seconds;
    announce = text;
  };
  const later = (seconds: number, run: () => void) => setTimeout(() => !disposed && run(), seconds * 1000);
  /** Ralenti du coup décisif : la fin du match se savoure. */
  let slowUntil = 0;

  // Entraînement : données du dernier coup, historique des entrées, enregistrement du partenaire.
  let frames: DuelState["frames"] = null;
  let lastDamage = 0;
  const inputs: DuelState["inputs"] = [];
  let lastInput = -1;
  const BUTTONS: [number, string][] = [[Btn.light, "J"], [Btn.heavy, "K"], [Btn.special, "L"], [Btn.tech, "U"], [Btn.rise, "I"], [Btn.guard, "O"], [Btn.super, "P"], [Btn.taunt, "Y"]];
  const trackInput = (mask: number, facing: 1 | -1) => {
    const fwd = mask & (facing === 1 ? Btn.right : Btn.left) ? 1 : 0;
    const back = mask & (facing === 1 ? Btn.left : Btn.right) ? 1 : 0;
    const dir = 5 + fwd - back + (mask & Btn.down ? -3 : mask & Btn.up ? 3 : 0);
    const buttons = BUTTONS.filter(([b]) => mask & b).map(([, k]) => k).join("");
    const key = dir * 1024 + (mask & ~(Btn.left | Btn.right | Btn.up | Btn.down));
    if (key === lastInput && inputs[0]) inputs[0].frames = Math.min(99, inputs[0].frames + 1);
    else {
      inputs.unshift({ dir, buttons, frames: 1 });
      inputs.length = Math.min(inputs.length, 12);
      lastInput = key;
    }
  };
  const RECORD_MAX = 10 * FPS;
  const recorder = { mode: "idle" as "idle" | "recording" | "playing", buf: [] as number[], at: 0 };
  const swapSides = (mask: number) => (mask & ~(Btn.left | Btn.right)) | (mask & Btn.left ? Btn.right : 0) | (mask & Btn.right ? Btn.left : 0);
  /** Enregistré vu du partenaire (avant, arrière), rejoué selon son orientation du moment. */
  const relative = (mask: number, facing: 1 | -1) => (facing === 1 ? mask : swapSides(mask));
  const toggleRecording = () => {
    if (opts.mode !== "training") return;
    if (recorder.mode === "recording") {
      recorder.mode = "idle";
      say(`Séquence enregistrée : ${(recorder.buf.length / FPS).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} s`, 1.2);
    } else {
      recorder.mode = "recording";
      recorder.buf = [];
      say("Enregistrement du partenaire", 1.2);
    }
    emit(true);
  };
  const togglePlayback = () => {
    if (opts.mode !== "training") return;
    if (recorder.mode === "playing") recorder.mode = "idle";
    else if (recorder.buf.length) {
      recorder.mode = "playing";
      recorder.at = 0;
      say("Le partenaire rejoue la séquence", 1.2);
    } else say("Aucune séquence enregistrée", 1.2);
    emit(true);
  };

  // Chargement : les deux combattants et le décor de Sakura World.
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const bodyUrl = (id: FighterId) => {
    const look = FIGHTERS[id].look;
    return `${opts.assetBase}/characters/${"model" in look ? look.model : `duel_body_${look.body}`}.glb`;
  };
  const propUrl = (model: PropModel) => `${opts.assetBase}/props/${model}.glb`;
  const propScenes = new Map<PropModel, THREE.Object3D>();
  // Objets tenus et lancés par les deux combattants.
  const propModels = [
    ...new Set(
      [opts.p1, opts.p2].flatMap((id) => [
        ...(FIGHTERS[id].props ?? []).map((p) => p.model),
        ...Object.values(FIGHTERS[id].moves).flatMap((m) => (m.projectile?.model ? [m.projectile.model] : [])),
      ]),
    ),
  ];
  const needsHair = [opts.p1, opts.p2].some((id) => !("model" in FIGHTERS[id].look));
  const urls = [
    bodyUrl(opts.p1),
    bodyUrl(opts.p2),
    needsHair ? `${opts.assetBase}/characters/duel_hair.glb` : bodyUrl(opts.p1),
    `${opts.assetBase}/characters/duel_moves.glb`,
    `${opts.assetBase}/../kawaii-town/props/japanese_paper_lantern.glb`,
    `${opts.assetBase}/../kawaii-town/props/japanese_stone_lantern.glb`,
    `${opts.assetBase}/../kawaii-town/vegetation/sakura_tree_low_poly.glb`,
    ...stage.backdrops.map((b) => `${opts.assetBase}/environment/${b.model}.glb`),
    ...stage.props.map((p) => `${opts.assetBase}/props/${p.model}.glb`),
    ...propModels.map(propUrl),
    ...(stage.hall ? [`${opts.assetBase}/environment/duel_machiya_kit.glb`] : []),
  ];
  const unique = [...new Set(urls)];
  let done = 0;
  const cache = new Map(
    unique.map((u) => [
      u,
      loader.loadAsync(u).then((g) => {
        done++;
        loaded = done / unique.length;
        emit(true);
        return g;
      }),
    ]),
  );
  const loads = urls.map((u) => cache.get(u)!);

  const fit = (src: THREE.Object3D, height: number) => {
    const o = src.clone(true);
    const box = new THREE.Box3().setFromObject(o);
    const s = height / (box.max.y - box.min.y || 1);
    o.scale.multiplyScalar(s);
    const c = box.getCenter(new THREE.Vector3());
    o.position.set(-c.x * s, -box.min.y * s, -c.z * s);
    const g = new THREE.Group();
    g.add(o);
    g.traverse((m) => m instanceof THREE.Mesh && (m.castShadow = !lowPower));
    return g;
  };

  const makeView = (body: GLTF, hair: GLTF, moves: GLTF, id: FighterId, side: 0 | 1): View => {
    const def = FIGHTERS[id];
    const look = def.look;
    let root: THREE.Object3D;
    let clips: THREE.AnimationClip[];
    // Seuls les gestes du combattant sont transposés sur son squelette.
    const wanted = new Set([...SHARED_CLIPS, def.idle, def.walkClip, def.winClip, def.blockClip, def.introClip ?? "Intro_Ready", def.tauntClip ?? "Taunt", ...Object.values(def.moves).map((m) => m.clip.replace(/^Crouch:/, ""))]);
    const used = moves.animations.filter((c) => wanted.has(c.name));
    if ("model" in look) {
      root = cloneSkinned(body.scene);
      root.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.castShadow = !lowPower;
        o.frustumCulled = false;
      });
      clips = retargetToMixamo(used, cloneSkinned(moves.scene), root);
    } else {
      root = buildAvatar(body.scene, hair.scene, look, !lowPower);
      const pelvis = (o: THREE.Object3D) => o.getObjectByName("pelvis")?.position ?? new THREE.Vector3();
      clips = retarget(used, pelvis(moves.scene), pelvis(body.scene));
    }
    const box = new THREE.Box3().setFromObject(root);
    const k = look.height / (box.max.y - box.min.y || 1);
    root.scale.setScalar(k);
    // Les modèles Sketchfab n'ont pas leur origine aux pieds.
    if ("model" in look) root.position.set(-(box.min.x + box.max.x) * k / 2, -box.min.y * k, -(box.min.z + box.max.z) * k / 2);
    const hanging = def.props ? attachProps(root, def.props, propScenes, !lowPower) : [];
    const holder = new THREE.Group();
    holder.add(root);
    scene.add(holder);
    const gaze = createGaze(holder);
    const mixer = new THREE.AnimationMixer(root);
    const actions: Record<string, THREE.AnimationAction> = {};
    clips = withCrouch(clips, [def.moves.low.clip.replace(/^Crouch:/, ""), def.moves.heavy.clip, def.blockClip ?? "Sword_Block"]);
    for (const c of clips) actions[c.name] = mixer.clipAction(c);
    actions[def.idle]?.play();
    const f = match.f[side];
    return { root: holder, mixer, actions, twins: {}, playing: actions[def.idle] ?? null, current: def.idle, key: "", px: f.x, py: f.y, yaw: f.facing * (Math.PI / 2), gaze, gazeWeight: 0, hanging };
  };

  Promise.all(loads)
    .then(([g1, g2, hair, moves, lantern, stone, tree, ...backdrops]) => {
      if (disposed) return;
      audio.prepare();
      propModels.forEach((m, i) => propScenes.set(m, backdrops[stage.backdrops.length + stage.props.length + i]!.scene));
      if (stage.hall) scene.add(buildHall(backdrops.at(-1)!.scene));
      views[0] = makeView(g1!, hair!, moves!, opts.p1, 0);
      views[1] = makeView(g2!, hair!, moves!, opts.p2, 1);
      const [l, st, tr] = [lantern, stone, tree];
      if (l && stage.hanging) for (const x of [-12, -8, -4, 0, 4, 8, 12]) {
        const o = fit(l.scene, 0.7);
        o.position.set(x, 3.2, -2.4);
        scene.add(o);
      }
      if (st) for (const [x, z] of [...(stage.hall ? [] : [[-STAGE_HALF - 1.4, -1.6], [STAGE_HALF + 1.4, -1.6]]), ...stage.stones]) {
        const o = fit(st.scene, 1.6);
        o.position.set(x!, 0, z!);
        scene.add(o);
      }
      if (tr) for (const [x, z, h] of stage.trees) {
        const o = fit(tr.scene, h);
        o.position.set(x, 0, z);
        scene.add(o);
      }
      stage.props.forEach((p, i) => {
        const g = backdrops[stage.backdrops.length + i];
        if (!g) return;
        const o = fit(g.scene, p.height);
        o.position.set(p.x, 0, p.z);
        o.rotation.y = p.rot ?? 0;
        scene.add(o);
      });
      stage.backdrops.forEach((b, i) => {
        const g = backdrops[i];
        if (!g) return;
        const o = fit(g.scene, b.height);
        o.position.set(b.x, b.y ?? 0, b.z);
        scene.add(o);
      });
      ready = true;
      emit(true);
    })
    .catch((err: unknown) => {
      console.error(err);
      if (!disposed) opts.onError("assets");
    });

  // Entrées : clavier, manettes, boutons tactiles.
  const keys = new Set<string>();
  /** Touches enfoncées depuis la dernière image de simulation : un appui bref entre deux images compte quand même. */
  const tapped = new Set<string>();
  let touchMask = 0;
  const onKeyDown = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (opts.mode === "training" && !e.repeat && (k === "r" || k === "t")) {
      e.preventDefault();
      return k === "r" ? toggleRecording() : togglePlayback();
    }
    if (k in KEYS_P1 || k in KEYS_P2) e.preventDefault();
    keys.add(k);
    tapped.add(k);
  };
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
  const onBlur = () => keys.clear();
  container.addEventListener("keydown", onKeyDown);
  container.addEventListener("keyup", onKeyUp);
  container.addEventListener("blur", onBlur);

  const fromKeys = (map: Record<string, number>) => {
    let mask = 0;
    for (const k of keys) mask |= map[k] ?? 0;
    for (const k of tapped) mask |= map[k] ?? 0;
    return mask;
  };
  const fromPad = (pad: Gamepad | null | undefined) => {
    if (!pad?.connected) return 0;
    const ax = pad.axes[0] ?? 0;
    const ay = pad.axes[1] ?? 0;
    const b = (i: number) => !!pad.buttons[i]?.pressed;
    let mask = 0;
    if (ax < -0.4 || b(14)) mask |= Btn.left;
    if (ax > 0.4 || b(15)) mask |= Btn.right;
    if (ay > 0.5 || b(13)) mask |= Btn.down;
    if (ay < -0.6 || b(12) || b(0)) mask |= Btn.up;
    if (b(2)) mask |= Btn.light;
    if (b(3)) mask |= Btn.heavy;
    if (b(1)) mask |= Btn.special;
    if (b(5)) mask |= Btn.super;
    if (b(4)) mask |= Btn.tech;
    if (b(6)) mask |= Btn.rise;
    if (b(7)) mask |= Btn.guard;
    if (b(8)) mask |= Btn.taunt;
    return mask;
  };

  const handleEvents = (events: MatchEvent[]) => {
    for (const e of events) {
      if (e.type === "round") {
        say(match.training ? "Entraînement" : e.final ? "Manche décisive" : `Manche ${e.round}`, 1.3);
        announcer(e.final ? ANNOUNCER.final : ANNOUNCER.round[Math.min(e.round, 3) - 1]!);
      } else if (e.type === "fight") {
        audio.bell();
        announcer(ANNOUNCER.fight);
        say("Combattez !", 0.9);
      } else if (e.type === "attack") {
        audio.swing();
        // Nom des techniques réservé aux lecteurs d'écran : l'écran reste au combat.
        const who = match.f[e.who];
        const mv = who.def.moves[e.move];
        if (e.move === "light" || e.move === "low") shout(e.who, (v) => v.attack, { chance: 0.55, gain: 0.75 });
        else if (e.move === "heavy" || e.move === "sweep" || e.move === "command" || e.move === "throw") shout(e.who, (v) => v.attack, { gain: 0.9 });
        else shout(e.who, (v) => v.strong, { gain: e.move === "super" ? 1.15 : 1, rate: e.move === "super" ? 0.95 : 1 });
        if (mv.ex) {
          // Technique renforcée : éclat doré et mention brève, comme une furie en plus petit.
          spark(who.x, 1.2, "#ffd76b", 28);
          say("Renforcé !", 0.6);
          announce = `${mv.name}, renforcée`;
        } else if (e.move === "tech" || e.move === "rise" || e.move === "rev" || e.move === "super") announce = mv.name;
      }
      else if (e.type === "projectile") audio.shoot();
      else if (e.type === "clash") {
        spark(e.x, e.y, "#ffffff", 24);
        burst(e.x, e.y, "#ffffff", true);
      }
      else if (e.type === "grab") audio.grab();
      else if (e.type === "dizzy") {
        audio.dizzy();
        say("Étourdi !", 1);
        announce = `${match.f[e.who].def.name} est étourdi : martelez les touches pour reprendre ses esprits`;
      } else if (e.type === "guardBreak") {
        audio.guardBreak(e.x);
        spark(e.x, e.y, "#8fd3ff", 40);
        puff(T.circle, "#8fd3ff", e.x, e.y, 0.6, 0.4, { grow: 5 });
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          puff(pick(T.spark), "#cfeaff", e.x, e.y, 0.45, 0.45, { vx: Math.cos(a) * 4, vy: Math.sin(a) * 4, grow: 0.4 });
        }
        if (!opts.reducedMotion) shake = 0.2;
        say("Garde brisée !", 1);
        announce = `Garde ${ofName(match.f[e.who].def.name)} brisée`;
      } else if (e.type === "parry") {
        audio.block(e.x);
        spark(e.x, e.y, "#ffe08a", 28);
        puff(T.circle, "#ffe08a", e.x, e.y, 0.5, 0.3, { grow: 4 });
        say("Parade !", 0.8);
        announce = `Parade ${ofName(match.f[e.who].def.name)}`;
      } else if (e.type === "rise") {
        audio.swing();
        shout(e.who, (v) => v.effort, { gain: 0.7 });
        puff(T.smoke, "#d9cbb0", e.x, 0.2, 0.9, 0.45, { vx: e.back ? -match.f[e.who].facing * 1.5 : 0, vy: 0.3, grow: 1.4, alpha: 0.5 });
        announce = `${match.f[e.who].def.name} se relève ${e.back ? "en roulant en arrière" : "aussitôt"}`;
      } else if (e.type === "taunt") {
        const who = match.f[e.who];
        audio.taunt(who.x);
        say("Provocation !", 0.8);
        announce = `Provocation ${ofName(who.def.name)} : jauge de furie adverse entamée`;
      } else if (e.type === "tech") {
        audio.block(e.x);
        shout(e.who, (v) => v.effort, { gain: 0.8 });
        spark(e.x, e.y, "#ffffff", 16);
        say("Dégagement !", 0.8);
      }
      else if (e.type === "frames") {
        if (opts.mode === "training" && e.who === 0) {
          const name = match.f[0].def.moves[e.move].name;
          frames = { move: name, startup: e.startup, damage: lastDamage, blocked: e.blocked, advantage: e.advantage, note: e.note };
        }
      } else if (e.type === "hit") {
        lastDamage = e.damage;
        if (e.blocked) audio.block(e.x);
        else {
          audio.hit(e.heavy, e.x);
          shout((1 - e.who) as 0 | 1, (v) => v.hurt, { chance: e.heavy ? 1 : 0.5, gain: e.heavy ? 0.95 : 0.75 });
        }
        spark(e.x, e.y, e.blocked ? "#8fd3ff" : e.heavy ? "#ffb347" : "#fff1c2", e.blocked ? 10 : e.heavy ? 26 : 16);
        burst(e.x, e.y, e.heavy ? "#ffb347" : "#fff1c2", e.heavy, e.blocked);
        if (!e.blocked && !opts.reducedMotion) shake = e.counter ? 0.22 : e.heavy ? 0.16 : 0.07;
        if (e.counter) {
          burst(e.x, e.y, "#ff5a4f", true);
          announce = `Contre ${ofName(match.f[e.who].def.name)}`;
        }
        // Riposte dès la reprise de la main, premier coup de la manche : annoncés comme dans les salles d'arcade.
        const mark = match.training ? null : e.reversal ? "Riposte" : e.first ? "Premier coup" : null;
        if (mark) {
          say(`${mark} !`, 0.8);
          announce = `${e.counter ? "Contre et " : ""}${e.counter ? mark.toLowerCase() : mark} ${ofName(match.f[e.who].def.name)}`;
        }
        if (!e.blocked) comboDamage = e.combo > 1 ? comboDamage + e.damage : e.damage;
        if (!e.blocked && (e.combo >= 2 || opts.mode === "training")) {
          combo = { who: e.who, hits: e.combo, damage: Math.round(comboDamage) };
          comboUntil = clock + (opts.mode === "training" ? 2.5 : 1.2);
        }
      } else if (e.type === "ko") {
        audio.ko(e.timeout || e.loser === null ? null : match.f[e.loser].x);
        if (e.loser !== null) shout(e.loser, (v) => [v.ko], { gain: 1.1, rate: voiceOf[e.loser]!.set.koRate ?? 1 });
        if (e.timeout) announcer(ANNOUNCER.time);
        if (e.how === "perfect") announcer(ANNOUNCER.perfect, 1.1);
        else if (e.how === "draw") announcer(ANNOUNCER.draw, 1.1);
        say(e.timeout ? "Temps écoulé !" : e.loser === null ? "Double K.-O. !" : "K.-O. !", 1.2);
        // Les manches sont déjà comptées quand l'événement arrive ici.
        const decisive = match.f.some((f) => f.rounds >= ROUNDS_TO_WIN);
        if (decisive && !e.timeout && !opts.reducedMotion && !lockstep) slowUntil = clock + 0.45;
        const extra = e.how === "perfect" ? "Parfait !" : e.how === "super" ? "Achevé par la furie !" : e.how === "draw" ? "Égalité !" : null;
        if (extra) later(1.1, () => say(extra, 1.2));
      } else if (e.type === "roundWin") {
        const text = e.winner === null ? "Égalité pour cette manche" : `${match.f[e.winner].def.name} remporte la manche`;
        setTimeout(() => !disposed && (announce = text), 1600);
      } else if (e.type === "match") {
        audio.win();
        if (opts.mode === "cpu" && e.winner !== null) announcer(e.winner === 0 ? ANNOUNCER.win : ANNOUNCER.lose, 0.8);
        say(e.winner === null ? "Match nul !" : `${match.f[e.winner].def.name} gagne le duel !`, 9999);
      }
    }
  };

  /** `fit` : durée voulue en secondes, la vitesse du clip s'y ajuste. */
  const clipFor = (f: Fighter, v: View): { name: string; once?: boolean; speed?: number; fit?: number; restart?: string } => {
    const def = f.def;
    // Entrée en scène avant la première manche ; la dernière pose, en garde, tient jusqu'au signal.
    if (match.phase === "intro" && match.round === 1 && !match.training) return { name: def.introClip ?? "Intro_Ready", once: true, fit: INTRO_FIRST / FPS - 0.4 };
    if (f.move) {
      const mv = def.moves[f.move];
      // Chaîne de coups rapides : un geste sur deux emprunte celui du coup fort (direct, puis cross…).
      const name =
        f.move === "light" && f.chain % 2 === 1 && v.actions[def.moves.heavy.clip] ? def.moves.heavy.clip : f.move === "low" && f.chain % 2 === 1 && !KICK.test(def.moves.heavy.clip) && v.actions[`Crouch:${def.moves.heavy.clip}`] ? `Crouch:${def.moves.heavy.clip}` : mv.clip;
      return { name, once: true, restart: `${f.move}${f.chain}` };
    }
    switch (f.state) {
      case "walk":
        return { name: def.walkClip ?? "Walk_Loop", speed: 1.2 };
      case "back":
        return { name: def.walkClip ?? "Walk_Loop", speed: -1 };
      case "jump":
        return { name: "Jump_Loop" };
      case "hit":
        return { name: f.combo % 2 ? "Hit_Head" : "Hit_Chest", once: true, restart: `hit${f.combo}` };
      case "crouch":
        return { name: "Crouch_Idle_Loop" };
      case "block":
        return { name: `${f.crouching ? "Crouch:" : ""}${def.blockClip ?? "Sword_Block"}`, once: true, speed: 1.6 };
      case "thrown":
        return { name: "Hit_Chest", once: true, speed: 0.5 };
      case "broken":
        return { name: "Idle_Shield_Break", once: true, speed: 1.2 };
      case "dizzy":
        return { name: "Zombie_Idle_Loop", speed: 0.8 };
      case "taunt":
        return { name: def.tauntClip ?? "Taunt", once: true, fit: TAUNT_FRAMES / FPS };
      case "dodge":
        return { name: f.vx * f.facing >= 0 ? "Dash_Fwd" : "Dash_Back", once: true, speed: 2 };
      case "knockdown":
        return f.hp > 0 && f.stun < 24 ? { name: "LayToIdle", once: true, speed: 1.6 } : { name: "Hit_Knockback", once: true };
      case "ko":
        return { name: "Death01", once: true };
      case "win":
        return { name: def.winClip ?? def.idle, once: !!def.winClip };
      default:
        return { name: def.idle };
    }
  };

  const animate = (i: 0 | 1, dt: number, frozen: boolean) => {
    const v = views[i];
    if (!v) return;
    const f = match.f[i];
    // Entre deux images de simulation (60 par seconde), la position est interpolée : fluide sur un écran à 120 Hz.
    const alpha = frozen ? 1 : Math.min(1, acc * FPS);
    v.root.position.set(v.px + (f.x - v.px) * alpha, v.py + (f.y - v.py) * alpha, 0);
    // Demi-tour en quelques centièmes de seconde plutôt qu'instantané.
    const yaw = f.facing * (Math.PI / 2);
    v.yaw += (yaw - v.yaw) * (opts.reducedMotion ? 1 : 1 - Math.exp(-dt * 30));
    v.root.rotation.y = v.yaw;
    // Clignote pendant l'invulnérabilité au réveil.
    v.root.visible = !(f.invuln > 0 && !f.move && f.state === "idle" && Math.floor(clock * 20) % 2 === 0);
    const want = clipFor(f, v);
    const name = v.actions[want.name] ? want.name : f.def.idle;
    const base = v.actions[name];
    if (!base) return;
    let action = v.playing ?? base;
    const key = `${name}:${want.restart ?? ""}:${f.state === "attack" || f.move ? f.t < 2 : ""}`;
    const restart = !!want.restart && key !== v.key && (f.t < 2 || f.state === "hit");
    if (name !== v.current || restart) {
      const prev = v.playing;
      action = base;
      // Le même geste rejoué (coup rapide enchaîné, coups encaissés) passe par une seconde instance pour se fondre dans le premier.
      if (prev === base) action = v.twins[name] ??= v.mixer.clipAction(base.getClip().clone());
      action.reset();
      action.setLoop(want.once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
      action.clampWhenFinished = !!want.once;
      action.timeScale = want.fit ? action.getClip().duration / want.fit : (want.speed ?? 1);
      action.play();
      const fade = f.move ? (f.chain > 0 ? 0.06 : 0.09) : f.state === "hit" ? 0.06 : 0.18;
      if (prev && prev !== action) prev.crossFadeTo(action, fade, false);
      v.current = name;
      v.playing = action;
    }
    v.key = key;
    // Attaques : la pose suit les images du sim (interpolées entre deux pas), l'impact du clip tombe sur la première image active.
    if (f.move) {
      const mv = f.def.moves[f.move];
      const d = action.getClip().duration;
      const t = f.t + (frozen ? 0 : Math.min(1, acc * FPS));
      const hitAt = d * IMPACT;
      action.timeScale = 0;
      action.time = t < mv.startup ? (t / mv.startup) * hitAt : Math.min(d, hitAt + ((t - mv.startup) / (mv.active + mv.recovery)) * (d - hitAt));
    }
    if (!frozen) {
      v.mixer.update(dt);
      lookAtOpponent(v, i, dt);
      settleProps(v.hanging);
    }
  };

  /** Après l'animation, le cou puis la tête se tournent vers la tête de l'adversaire (angle borné, fondu selon l'état). */
  const lookAtOpponent = (v: View, i: 0 | 1, dt: number) => {
    const f = match.f[i];
    const o = match.f[1 - i]!;
    const want = f.state === "idle" || f.state === "walk" || f.state === "back" || f.state === "block" || f.state === "jump" ? 0.85 : f.state === "attack" ? 0.5 : 0;
    v.gazeWeight += (want - v.gazeWeight) * (1 - Math.exp(-dt * 10));
    const other = views[1 - i]?.gaze.at(-1)?.bone;
    if (other) other.getWorldPosition(_gt);
    else _gt.set(o.x, o.y + 1.6, 0);
    // Le regard reste dans le plan du combat.
    v.root.updateMatrixWorld(true);
    const head = v.gaze.at(-1)?.bone.getWorldPosition(new THREE.Vector3());
    if (head) _gt.z = head.z;
    applyGaze(v.gaze, _gt, v.gazeWeight);
  };

  let lastEmit = 0;
  let lastKey = "";
  const emit = (force = false) => {
    const now = performance.now();
    if (!force && now - lastEmit < 100) return;
    lastEmit = now;
    const view = (f: Fighter): DuelFighterView => ({
      id: f.id,
      name: f.def.name,
      hp: Math.ceil(f.hp),
      max: f.def.health,
      meter: Math.floor(f.meter),
      rounds: f.rounds,
      stun: Math.round((f.dizzy / STUN_MAX) * 100),
      guard: Math.round((f.guard / GUARD_MAX) * 100),
      status: f.state === "dizzy" ? "dizzy" : f.state === "broken" ? "broken" : null,
    });
    const state: DuelState = {
      phase: ready ? match.phase : "loading",
      loaded,
      round: match.round,
      timer: timerSeconds(match),
      fighters: [view(match.f[0]), view(match.f[1])],
      banner: clock < bannerUntil ? banner : null,
      announce,
      winner: match.winner,
      combo: clock < comboUntil ? combo : null,
      waiting: stalled > 0.4,
      results: match.results,
      frames,
      inputs: opts.mode === "training" ? inputs : [],
      recorder: { mode: recorder.mode, seconds: Math.round((recorder.buf.length / FPS) * 10) / 10 },
    };
    const key = JSON.stringify(state);
    if (key === lastKey) return;
    lastKey = key;
    opts.onState(state);
  };

  const resize = () => {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  const snap = () => {
    for (const [i, v] of views.entries()) if (v) [v.px, v.py] = [match.f[i]!.x, match.f[i]!.y];
  };
  let raf = 0;
  let last = performance.now();
  let acc = 0;
  const camPos = new THREE.Vector3(0, 2, 9);
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    // Ralenti : le temps du jeu passe à 35 % (0,45 s de jeu, un peu plus d'une seconde réelle).
    const dt = Math.min(0.1, (now - last) / 1000) * (clock < slowUntil ? 0.35 : 1);
    const elapsed = (now - last) / 1000;
    last = now;
    if (paused) return;
    adaptResolution(elapsed);
    clock += dt;
    if (ready && match.phase !== "over" && lockstep) {
      acc += dt;
      let steps = 0;
      // Au rythme de l'horloge, ou plus vite pour rattraper l'adversaire ; jamais sans ses entrées.
      while (steps < 240 && (acc >= 1 / FPS || lockstep.behind())) {
        const inputs = lockstep.next(() => {
          const mask = fromKeys(KEYS_P1) | fromKeys(KEYS_P2) | touchMask | fromPad(navigator.getGamepads?.()[0]);
          tapped.clear();
          return mask;
        });
        if (!inputs) {
          acc = Math.min(acc, 1 / FPS);
          stalled += dt;
          break;
        }
        stalled = 0;
        acc = Math.max(0, acc - 1 / FPS);
        steps++;
        const hp = match.f[0].hp + match.f[1].hp;
        snap();
        handleEvents(stepMatch(match, inputs));
        if (lockstep.frame % HASH_EVERY === 0) lockstep.link.hash(lockstep.frame, stateHash(match));
        if (match.f[0].hp + match.f[1].hp !== hp) emit(true);
      }
    } else if (ready && match.phase !== "over") {
      acc += dt;
      while (acc >= 1 / FPS) {
        acc -= 1 / FPS;
        let p1 = fromKeys(KEYS_P1) | (opts.mode !== "versus" ? fromKeys(KEYS_P2) : 0) | touchMask | fromPad(navigator.getGamepads?.()[0]);
        const dummy = opts.dummy ?? "stand";
        let p2 =
          opts.mode === "versus" ? fromKeys(KEYS_P2) | fromPad(navigator.getGamepads?.()[1]) : opts.mode === "cpu" || dummy === "cpu" ? cpuInput(match, 1, cpu) : dummyInput(match, dummy);
        if (opts.mode === "training" && match.phase === "fight") {
          const partner = match.f[1].facing;
          if (recorder.mode === "recording") {
            // Le joueur pilote le partenaire ; son propre combattant attend.
            recorder.buf.push(relative(p1, partner));
            p2 = p1;
            p1 = 0;
            if (recorder.buf.length >= RECORD_MAX) toggleRecording();
          } else if (recorder.mode === "playing") {
            p2 = relative(recorder.buf[recorder.at]!, partner);
            recorder.at = (recorder.at + 1) % recorder.buf.length;
          }
          trackInput(recorder.mode === "recording" ? p2 : p1, recorder.mode === "recording" ? partner : match.f[0].facing);
        }
        const hp = match.f[0].hp + match.f[1].hp;
        tapped.clear();
        snap();
        handleEvents(stepMatch(match, [p1, p2]));
        if (match.f[0].hp + match.f[1].hp !== hp) emit(true);
      }
    }
    const frozen = match.hitstop > 0;
    animate(0, dt, frozen);
    animate(1, dt, frozen);
    updateDizzy(0);
    updateDizzy(1);

    updateCharge(0, frozen ? 0 : dt);
    updateCharge(1, frozen ? 0 : dt);
    // Attaque de zone (frappe aussi derrière) : flammes qui jaillissent du sol sur toute sa portée.
    for (const f of match.f) {
      const mv = f.move && f.state === "attack" ? f.def.moves[f.move] : null;
      if (frozen || !mv || mv.reach[0] > -1 || f.t < mv.startup || f.t >= mv.startup + mv.active || Math.random() > (lowPower ? 0.3 : 0.7)) continue;
      const x = f.x + f.facing * (mv.reach[0] + Math.random() * (mv.reach[1] - mv.reach[0]));
      puff(pick(T.flame), f.def.color, x, 0.2, 0.7, 0.45, { vy: 3 + Math.random() * 2, grow: 0.6, spin: 2 });
    }
    for (const p of match.projectiles) {
      let shot = shots.get(p);
      const owner = match.f[p.owner];
      const mv = owner.def.moves[p.move].projectile!;
      if (!shot) shots.set(p, (shot = makeShot(mv.kind, mv.size, mv.color ?? owner.def.color, Math.sign(p.vx) || owner.facing, mv.model)));
      shot.x = p.x - (frozen ? 0 : (p.vx / FPS) * (1 - Math.min(1, acc * FPS)));
      shot.y = p.y;
      shot.group.position.set(shot.x, p.y, 0);
      const pulse = 1 + Math.sin(clock * 28 + p.x * 3) * 0.1;
      shot.glow.material.rotation += dt * (shot.kind === "wave" ? -8 : 2);
      shot.glow.scale.set(shot.glowSize.x * pulse, shot.glowSize.y * pulse, 1);
      // Shuriken : tourne dans son plan ; kunaï : file droit.
      if (shot.spin) shot.core!.rotation.z -= dt * 24 * Math.sign(p.vx);
      else if (shot.core && shot.kind !== "bolt" && !(mv.model && propScenes.has(mv.model))) shot.core.rotation.set(shot.core.rotation.x + dt * 5, shot.core.rotation.y + dt * 7, 0);
      if (shot.flame) shot.flame.scale.setScalar(mv.size * (2.2 + Math.sin(clock * 40) * 0.25));
      if (shot.ring) shot.ring.material.rotation -= dt * 10;
      // Traînée : sprites lâchés derrière le projectile, qui s'éteignent en rétrécissant.
      shot.trail -= dt;
      if (shot.trail <= 0 && !frozen) {
        shot.trail = lowPower ? 0.05 : 0.025;
        const back = -Math.sign(p.vx) * 1.5;
        const jitter = (Math.random() - 0.5) * mv.size * 0.5;
        if (shot.kind === "fire") puff(pick(T.flame), shot.color, p.x, p.y + jitter, mv.size * 1.8, 0.3, { vx: back, vy: 0.6, grow: 0.3, spin: 3 });
        else if (shot.kind === "orb") puff(pick(T.magic), shot.color, p.x, p.y + jitter, mv.size * 1.5, 0.28, { vx: back, grow: 0.4, spin: 4 });
        else if (shot.kind === "star") puff(pick(T.star), shot.color, p.x, p.y + jitter, mv.size * 1.2, 0.35, { vx: back, vy: jitter * 2, grow: 0.2, spin: 8 });
        else if (shot.kind === "bolt") puff(pick(T.spark), shot.color, p.x, p.y + jitter * 0.4, 0.5, 0.16, { vx: back, grow: 0.4 });
        else puff(T.smoke, shot.color, p.x, p.y - mv.size * 0.2, mv.size * 1.6, 0.4, { vx: back * 0.5, vy: 0.4, grow: 1.6, alpha: 0.6 });
      }
    }
    for (const [p, shot] of shots)
      if (!match.projectiles.includes(p as Match["projectiles"][number])) {
        scene.remove(shot.group);
        shot.flame?.material.dispose();
        shots.delete(p);
        puff(T.circle, shot.color, shot.x, shot.y, shot.size, 0.3, { grow: 3.5, alpha: 0.9 });
        puff(pick(T.flame), shot.color, shot.x, shot.y, shot.size * 2.2, 0.25, { grow: 1.6 });
      }
    updatePuffs(frozen ? 0 : dt);

    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i]!;
      s.life -= dt;
      const pos = s.points.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let k = 0; k < pos.count; k++) pos.setXYZ(k, pos.getX(k) + s.vel[k * 3]! * dt, pos.getY(k) + s.vel[k * 3 + 1]! * dt, pos.getZ(k) + s.vel[k * 3 + 2]! * dt);
      pos.needsUpdate = true;
      (s.points.material as THREE.PointsMaterial).opacity = Math.max(0, s.life / 0.35);
      if (s.life <= 0) {
        scene.remove(s.points);
        s.points.geometry.dispose();
        (s.points.material as THREE.Material).dispose();
        sparks.splice(i, 1);
      }
    }

    if (petalCount) {
      for (let i = 0; i < petalCount; i++) {
        petalPos[i * 3] = petalPos[i * 3]! + Math.sin(clock + i) * 0.3 * dt;
        petalPos[i * 3 + 1] = petalPos[i * 3 + 1]! - 0.5 * dt;
        if (petalPos[i * 3 + 1]! < 0) petalPos[i * 3 + 1] = 7;
      }
      petalGeo.attributes.position!.needsUpdate = true;
    }
    warm.intensity = 18 + Math.sin(clock * 3) * (opts.reducedMotion ? 0 : 1.5);

    // Caméra latérale : centrée entre les deux combattants, recule quand ils s'éloignent.
    const [a, b] = match.f;
    const sep = Math.abs(a.x - b.x);
    // Distance qui fait tenir les deux combattants et une marge dans la largeur de l'image, quel que soit le format.
    const portrait = camera.aspect < 1;
    const fov = portrait ? 50 : 36;
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    const tanH = Math.tan(THREE.MathUtils.degToRad(fov / 2)) * camera.aspect;
    const half = portrait ? Math.max(2.6, sep / 2 + 1.2) : opts.touch ? Math.max(4.6, sep / 2 + 2.2) : Math.max(6.2, sep / 2 + 3.2);
    const dist = THREE.MathUtils.clamp(half / tanH, 8, 22);
    const mid = THREE.MathUtils.clamp((a.x + b.x) / 2, -STAGE_HALF + half - 1.5, STAGE_HALF - half + 1.5);
    camPos.lerp(new THREE.Vector3(mid, 2.4 + Math.max(a.y, b.y) * 0.3, dist), 1 - Math.exp(-dt * 6));
    camera.position.copy(camPos);
    // Le brouillard ne touche que l'arrière-plan, même quand la caméra recule.
    (scene.fog as THREE.Fog).near = camPos.z + 4;
    (scene.fog as THREE.Fog).far = camPos.z + (stage.wall ? 30 : 50);
    if (shake > 0) {
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake;
      shake = Math.max(0, shake - dt);
    }
    // Les commandes tactiles occupent le bas : la scène remonte dans l'image, encore plus sur un téléphone couché.
    camera.lookAt(camPos.x, portrait ? 0.2 : opts.touch ? (camera.aspect > 1.6 ? -0.2 : 0.5) : 1.3, 0);
    moon.target.position.set(mid, 0, 0);
    moon.position.set(mid - 6, 12, 8);
    renderer.render(scene, camera);
    emit();
  };
  raf = requestAnimationFrame(frame);
  emit(true);

  return {
    setPaused(v) {
      paused = v;
      keys.clear();
      if (!v) {
        last = performance.now();
        container.focus();
      }
    },
    setMuted(m) {
      audio.muted = m;
    },
    setTouch(mask) {
      touchMask = mask;
    },
    toggleRecording,
    togglePlayback,
    rematch() {
      match = createMatch(opts.p1, opts.p2, opts.mode === "training");
      frames = null;
      slowUntil = 0;
      banner = null;
      announce = "Revanche !";
      combo = null;
      acc = 0;
      emit(true);
      container.focus();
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
        if (o instanceof THREE.Mesh || o instanceof THREE.Points) {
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
