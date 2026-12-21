import { sinCos } from "@nexus/dmath";
import { buildTrack, project, type TrackDef, type TrackGeometry } from "./track";

export const SIM_HZ = 60;
const DT = 1 / SIM_HZ;
/** Incrémenté à chaque changement qui modifie une trajectoire : le serveur refuse les preuves d'une autre version. */
export const SIM_VERSION = 1;
export const COUNTDOWN_TICKS = 3 * SIM_HZ;
export const STEER_STEPS = 8;

export const KART_RADIUS = 0.9;
const MAX_SPEED = 27;
const MAX_REVERSE = 7;
const ACCEL = 17;
const BRAKE = 34;
const COAST_DRAG = 5;
const GRASS_MAX = 13;
const GRASS_DRAG = 14;
const TURN_RATE = 2.1;
const DRIFT_MIN_SPEED = 11;
const GRIP = 0.78;
const DRIFT_GRIP = 0.93;
const BOOST_SPEED = 8;
const BOOST_ACCEL = 26;
const PAD_LENGTH = 5;
const PAD_HALF_WIDTH = 2;
const WALL_BOUNCE = 0.35;
const WALL_SLOWDOWN = 0.72;

/** Entrée d'un tick : seule chose que fournit un joueur, humain ou IA. */
export interface KartInput {
  /** 1 accélère, −1 freine puis recule, 0 roue libre. */
  throttle: -1 | 0 | 1;
  /** Direction quantifiée de −STEER_STEPS (gauche) à STEER_STEPS (droite). */
  steer: number;
  drift: boolean;
}

export const IDLE: KartInput = { throttle: 0, steer: 0, drift: false };

export type Surface = "asphalt" | "grass";

export interface KartState {
  x: number;
  z: number;
  /** Direction unitaire du kart. */
  fx: number;
  fz: number;
  vx: number;
  vz: number;
  /** Vitesse longitudinale signée. */
  speed: number;
  trackIndex: number;
  s: number;
  offset: number;
  surface: Surface;
  /** 1 tant que la ligne n'a pas été franchie, puis numéro du tour en cours ; laps + 1 une fois l'arrivée passée. */
  lap: number;
  checkpoints: number;
  finishTick: number | null;
  bestLapTicks: number | null;
  lapStartTick: number;
  drifting: -1 | 0 | 1;
  driftCharge: number;
  boostTicks: number;
  wallHits: number;
}

export type RaceEvent =
  | { type: "lap"; kart: number; lap: number; lapTicks: number }
  | { type: "finish"; kart: number; place: number; ticks: number }
  | { type: "boost"; kart: number; source: "pad" | "drift" }
  | { type: "wall"; kart: number; impact: number };

export type RacePhase = "countdown" | "racing" | "finished";

export interface Race {
  readonly track: TrackGeometry;
  readonly karts: readonly KartState[];
  readonly tick: number;
  readonly phase: RacePhase;
  /** Index des karts, du premier au dernier. */
  standings(): number[];
  /** Progression en mètres depuis le départ (négative avant la ligne). */
  progress(kart: number): number;
  step(inputs: readonly KartInput[]): void;
  takeEvents(): RaceEvent[];
}

export interface RaceOptions {
  karts: number;
  /** La course s'arrête quand ces karts ont fini (par défaut : tous). */
  finishWhen?: readonly number[];
}

/** Rotation de la direction (fx, fz) d'un angle a vers la droite. */
function rotate(k: KartState, a: number): void {
  const [sn, cs] = sinCos(a);
  const fx = k.fx * cs - k.fz * sn;
  const fz = k.fz * cs + k.fx * sn;
  const n = Math.sqrt(fx * fx + fz * fz);
  k.fx = fx / n;
  k.fz = fz / n;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export function createRace(def: TrackDef, options: RaceOptions): Race {
  const track = buildTrack(def);
  const L = track.length;
  const finishWhen = options.finishWhen ?? Array.from({ length: options.karts }, (_, i) => i);
  let tick = 0;
  let phase: RacePhase = "countdown";
  let finishedCount = 0;
  let events: RaceEvent[] = [];

  // Grille de départ en quinconce derrière la ligne.
  const start = { x: track.x[0]!, z: track.z[0]!, tx: track.tx[0]!, tz: track.tz[0]! };
  const karts: KartState[] = Array.from({ length: options.karts }, (_, i) => {
    const back = 6 + i * 4.5;
    const side = (i % 2 === 0 ? -1 : 1) * 2.6;
    const x = start.x - start.tx * back + -start.tz * side;
    const z = start.z - start.tz * back + start.tx * side;
    const p = project(track, x, z);
    return {
      x,
      z,
      fx: start.tx,
      fz: start.tz,
      vx: 0,
      vz: 0,
      speed: 0,
      trackIndex: p.index,
      s: p.s,
      offset: p.offset,
      surface: "asphalt",
      lap: 0,
      checkpoints: 3,
      finishTick: null,
      bestLapTicks: null,
      lapStartTick: COUNTDOWN_TICKS,
      drifting: 0,
      driftCharge: 0,
      boostTicks: 0,
      wallHits: 0,
    };
  });

  const progress = (i: number) => {
    const k = karts[i]!;
    if (k.lap === 0) return k.s - L;
    return (k.lap - 1) * L + k.s;
  };

  const standings = () =>
    karts
      .map((_, i) => i)
      .sort((a, b) => {
        const fa = karts[a]!.finishTick;
        const fb = karts[b]!.finishTick;
        if (fa !== null || fb !== null) {
          if (fa === null) return 1;
          if (fb === null) return -1;
          return fa - fb || a - b;
        }
        return progress(b) - progress(a) || a - b;
      });

  const drive = (i: number, input: KartInput) => {
    const k = karts[i]!;
    const racing = phase === "racing" && k.finishTick === null;
    const throttle = racing ? input.throttle : k.finishTick !== null ? 0 : 0;
    const steer = racing || k.finishTick !== null ? clamp(Math.trunc(input.steer), -STEER_STEPS, STEER_STEPS) / STEER_STEPS : 0;

    // Décomposition de la vitesse dans le repère du kart.
    const rx = -k.fz;
    const rz = k.fx;
    let fwd = k.vx * k.fx + k.vz * k.fz;
    let lat = k.vx * rx + k.vz * rz;

    const grass = k.surface === "grass";
    const boosting = k.boostTicks > 0;
    const top = (grass ? GRASS_MAX : MAX_SPEED) + (boosting ? BOOST_SPEED : 0);

    if (boosting) {
      fwd += BOOST_ACCEL * DT;
      k.boostTicks--;
    } else if (throttle > 0) fwd += ACCEL * (1 - clamp(fwd / top, 0, 1)) * DT + (fwd < 0 ? BRAKE * DT : 0);
    else if (throttle < 0) fwd -= (fwd > 0 ? BRAKE : ACCEL * 0.6) * DT;
    else fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), COAST_DRAG * DT);

    if (grass) fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), GRASS_DRAG * DT * (Math.abs(fwd) > GRASS_MAX ? 1 : 0.15));
    fwd = clamp(fwd, -MAX_REVERSE, top);

    // Drift : se déclenche bouton tenu en braquant à bonne vitesse, se termine au relâchement.
    if (input.drift && racing && k.drifting === 0 && steer !== 0 && fwd > DRIFT_MIN_SPEED && !grass) {
      k.drifting = steer > 0 ? 1 : -1;
      k.driftCharge = 0;
    }
    if (k.drifting !== 0 && (!input.drift || fwd < DRIFT_MIN_SPEED * 0.7 || grass)) {
      const level = k.driftCharge >= 1.4 ? 2 : k.driftCharge >= 0.7 ? 1 : 0;
      if (level > 0 && fwd >= DRIFT_MIN_SPEED * 0.7) {
        k.boostTicks = Math.max(k.boostTicks, level === 2 ? 60 : 30);
        events.push({ type: "boost", kart: i, source: "drift" });
      }
      k.drifting = 0;
      k.driftCharge = 0;
    }

    const speedFactor = clamp(Math.abs(fwd) / 6, 0, 1) * (1 - 0.3 * clamp(Math.abs(fwd) / MAX_SPEED, 0, 1));
    let yaw: number;
    if (k.drifting !== 0) {
      // Braquer dans le sens du drift le resserre, à contre-sens l'élargit.
      yaw = k.drifting * (1.25 + 0.75 * steer * k.drifting) * TURN_RATE * 0.62;
      k.driftCharge += DT * (0.6 + 0.4 * Math.abs(steer));
    } else yaw = steer * TURN_RATE * speedFactor * (fwd < 0 ? -1 : 1);
    rotate(k, yaw * DT);

    lat *= k.drifting !== 0 ? DRIFT_GRIP : GRIP;
    // La vitesse longitudinale suit la nouvelle direction ; la vitesse latérale résiduelle crée la glisse.
    const nrx = -k.fz;
    const nrz = k.fx;
    k.vx = k.fx * fwd + nrx * lat;
    k.vz = k.fz * fwd + nrz * lat;
    k.speed = fwd;
    k.x += k.vx * DT;
    k.z += k.vz * DT;
  };

  const constrain = (i: number) => {
    const k = karts[i]!;
    const prevS = k.s;
    let p = project(track, k.x, k.z, k.trackIndex);
    const limit = track.halfWidth + track.shoulder;
    if (Math.abs(p.offset) > limit) {
      // Mur : on replace le kart contre le mur et on renvoie la composante normale de sa vitesse.
      const side = p.offset > 0 ? 1 : -1;
      const nx = -p.tz * side;
      const nz = p.tx * side;
      const push = Math.abs(p.offset) - limit;
      k.x -= nx * push;
      k.z -= nz * push;
      const vn = k.vx * nx + k.vz * nz;
      if (vn > 0) {
        k.vx -= (1 + WALL_BOUNCE) * vn * nx;
        k.vz -= (1 + WALL_BOUNCE) * vn * nz;
        k.vx *= WALL_SLOWDOWN;
        k.vz *= WALL_SLOWDOWN;
        k.speed = k.vx * k.fx + k.vz * k.fz;
        if (vn > 2) {
          k.wallHits++;
          events.push({ type: "wall", kart: i, impact: vn });
        }
      }
      p = project(track, k.x, k.z, p.index);
    }
    k.trackIndex = p.index;
    k.s = p.s;
    k.offset = p.offset;
    k.surface = Math.abs(p.offset) > track.halfWidth ? "grass" : "asphalt";

    if (k.boostTicks === 0)
      for (const pad of track.def.boostPads) {
        const ds = k.s - pad.s;
        if (ds >= 0 && ds < PAD_LENGTH && Math.abs(k.offset - pad.offset) < PAD_HALF_WIDTH) {
          k.boostTicks = 50;
          events.push({ type: "boost", kart: i, source: "pad" });
        }
      }

    // Points de passage aux tiers du tour : interdisent de compter un tour en reculant sur la ligne.
    if (k.checkpoints === 0 && prevS < L / 3 && k.s >= L / 3 && k.s < L / 2) k.checkpoints = 1;
    if (k.checkpoints === 1 && prevS < (2 * L) / 3 && k.s >= (2 * L) / 3 && k.s < (5 * L) / 6) k.checkpoints = 2;
    const crossed = prevS > L * 0.8 && k.s < L * 0.2;
    if (crossed && k.checkpoints >= 2 && k.finishTick === null) {
      if (k.lap >= 1) {
        const lapTicks = tick - k.lapStartTick;
        k.bestLapTicks = k.bestLapTicks === null ? lapTicks : Math.min(k.bestLapTicks, lapTicks);
        events.push({ type: "lap", kart: i, lap: k.lap, lapTicks });
      }
      k.lap++;
      k.lapStartTick = tick;
      k.checkpoints = 0;
      if (k.lap > track.def.laps) {
        k.finishTick = tick;
        finishedCount++;
        events.push({ type: "finish", kart: i, place: finishedCount, ticks: tick - COUNTDOWN_TICKS });
      }
    } else if (prevS < L * 0.2 && k.s > L * 0.8 && k.lap >= 1) {
      // Franchir la ligne à reculons annule le tour : il faudra la repasser dans le bon sens.
      k.lap--;
      k.checkpoints = 2;
    }
  };

  const collide = () => {
    const min = KART_RADIUS * 2;
    for (let a = 0; a < karts.length; a++)
      for (let b = a + 1; b < karts.length; b++) {
        const ka = karts[a]!;
        const kb = karts[b]!;
        const dx = kb.x - ka.x;
        const dz = kb.z - ka.z;
        const d2 = dx * dx + dz * dz;
        if (d2 >= min * min || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d;
        const nz = dz / d;
        const overlap = (min - d) / 2;
        ka.x -= nx * overlap;
        ka.z -= nz * overlap;
        kb.x += nx * overlap;
        kb.z += nz * overlap;
        const rel = (kb.vx - ka.vx) * nx + (kb.vz - ka.vz) * nz;
        if (rel < 0) {
          const j = -rel * 0.75;
          ka.vx -= j * nx;
          ka.vz -= j * nz;
          kb.vx += j * nx;
          kb.vz += j * nz;
        }
      }
  };

  return {
    track,
    karts,
    get tick() {
      return tick;
    },
    get phase() {
      return phase;
    },
    standings,
    progress,
    step(inputs) {
      if (phase === "finished") return;
      tick++;
      if (phase === "countdown" && tick >= COUNTDOWN_TICKS) phase = "racing";
      for (let i = 0; i < karts.length; i++) drive(i, inputs[i] ?? IDLE);
      collide();
      for (let i = 0; i < karts.length; i++) constrain(i);
      if (finishWhen.every((i) => karts[i]?.finishTick !== null)) phase = "finished";
    },
    takeEvents() {
      const out = events;
      events = [];
      return out;
    },
  };
}
