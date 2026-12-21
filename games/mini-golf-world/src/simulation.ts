import type RAPIER_NS from "@dimforge/rapier3d-deterministic-compat";
import { surfaceHeight, toWorld, type CourseDef, type HoleDef } from "./course";
import { length2 } from "./dmath";
import { SIM_HZ, buildCoursePhysics, type CoursePhysics } from "./physics";
import {
  BALL_RADIUS,
  MAX_SHOT_SPEED,
  MIN_SHOT_SPEED,
  OUT_OF_BOUNDS_DEPTH,
  PENALTY_STROKES,
  canSink,
  strokeCap,
  totals,
  type HoleScore,
} from "./rules";

type Rapier = typeof RAPIER_NS;

/** Incrémenté à chaque changement qui modifie une trajectoire : le serveur refuse les preuves d'une autre version. */
export const SIM_VERSION = 1;
export const INTRO_TICKS = Math.round(1.6 * SIM_HZ);
export const SUNK_TICKS = Math.round(1.9 * SIM_HZ);
const REST_TICKS = Math.round(0.35 * SIM_HZ);
const REST_SPEED = 0.06;
const BOUNCE_COOLDOWN_TICKS = 10;
const SPEED_TOLERANCE = 1e-6;

export type SimPhase = "intro" | "aiming" | "rolling" | "sunk" | "finished";

export type SimEvent =
  | { type: "hole"; hole: number }
  | { type: "shot" }
  | { type: "bounce"; speed: number }
  | { type: "sunk"; strokes: number }
  | { type: "out" }
  | { type: "stopped"; distance: number }
  | { type: "cap"; strokes: number }
  | { type: "finished" };

/** Vitesse exacte appliquée à la balle : le serveur la rejoue telle quelle, sans recalculer de trigonométrie. */
export interface ShotRecord {
  tick: number;
  vx: number;
  vz: number;
}

export interface RoundProof {
  version: number;
  course: string;
  reducedMotion: boolean;
  shots: ShotRecord[];
}

export interface SimOptions {
  reducedMotion: boolean;
}

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface MiniGolfSimulation {
  readonly course: CourseDef;
  readonly physics: CoursePhysics;
  readonly tick: number;
  readonly phase: SimPhase;
  readonly phaseTicks: number;
  readonly holeIndex: number;
  readonly strokes: number;
  readonly scorecard: readonly HoleScore[];
  hole(): HoleDef;
  tee(): Vec3Like;
  cup(): Vec3Like;
  /** Refusé (false) hors phase de visée ou si la vitesse sort des bornes. */
  shoot(vx: number, vz: number): boolean;
  /** Abandonne le trou en cours à la limite de coups ; refusé hors phase de visée. */
  concede(): boolean;
  step(): void;
  takeEvents(): SimEvent[];
  proof(): RoundProof;
  dispose(): void;
}

export function isValidShotSpeed(vx: number, vz: number): boolean {
  if (!Number.isFinite(vx) || !Number.isFinite(vz)) return false;
  const s2 = vx * vx + vz * vz;
  return s2 >= MIN_SHOT_SPEED * MIN_SHOT_SPEED * (1 - SPEED_TOLERANCE) && s2 <= MAX_SHOT_SPEED * MAX_SHOT_SPEED * (1 + SPEED_TOLERANCE);
}

export function createSimulation(R: Rapier, course: CourseDef, options: SimOptions): MiniGolfSimulation {
  const physics = buildCoursePhysics(R, course);
  const ball = physics.ball;
  const introTicks = options.reducedMotion ? 0 : INTRO_TICKS;

  let tick = 0;
  let phase: SimPhase = "intro";
  let phaseTicks = 0;
  let holeIndex = 0;
  let strokes = 0;
  let restTicks = 0;
  let lastRest: Vec3Like = { x: 0, y: 0, z: 0 };
  let prevVel: Vec3Like = { x: 0, y: 0, z: 0 };
  let lastBounceTick = -BOUNCE_COOLDOWN_TICKS;
  let scorecard: HoleScore[] = course.holes.map((h) => ({ par: h.par, strokes: null }));
  const shots: ShotRecord[] = [];
  let events: SimEvent[] = [];

  const hole = () => course.holes[holeIndex]!;
  const cup = (): Vec3Like => {
    const h = hole();
    const [x, z] = toWorld(h, h.cup);
    return { x, y: surfaceHeight(h, h.cup) ?? 0, z };
  };
  const tee = (): Vec3Like => {
    const h = hole();
    const [x, z] = toWorld(h, h.tee);
    return { x, y: (surfaceHeight(h, h.tee) ?? 0) + BALL_RADIUS + 0.01, z };
  };

  const setPhase = (next: SimPhase) => {
    phase = next;
    phaseTicks = 0;
  };

  const placeBall = (p: Vec3Like) => {
    ball.setEnabled(true);
    ball.setTranslation(p, true);
    ball.setLinvel({ x: 0, y: 0, z: 0 }, true);
    ball.setAngvel({ x: 0, y: 0, z: 0 }, true);
  };

  const startHole = (index: number) => {
    holeIndex = index;
    const start = tee();
    placeBall(start);
    lastRest = start;
    strokes = 0;
    restTicks = 0;
    setPhase(introTicks > 0 ? "intro" : "aiming");
    events.push({ type: "hole", hole: index });
  };

  const finishHole = (finalStrokes: number) => {
    scorecard = scorecard.map((s, i) => (i === holeIndex ? { ...s, strokes: finalStrokes } : s));
  };

  const checkCap = () => {
    const cap = strokeCap(hole().par);
    if (phase === "aiming" && strokes >= cap) {
      finishHole(cap);
      setPhase("sunk");
      ball.setEnabled(false);
      events.push({ type: "cap", strokes: cap });
    }
  };

  const stepRolling = () => {
    const t = ball.translation();
    const v = ball.linvel();
    const speed = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
    const c = cup();

    const prevSpeed = Math.sqrt(prevVel.x * prevVel.x + prevVel.y * prevVel.y + prevVel.z * prevVel.z);
    if (speed > 0.5 && prevSpeed > 0.5 && tick - lastBounceTick > BOUNCE_COOLDOWN_TICKS) {
      const turn = (v.x * prevVel.x + v.y * prevVel.y + v.z * prevVel.z) / (speed * prevSpeed);
      if (turn < 0.55) {
        events.push({ type: "bounce", speed });
        lastBounceTick = tick;
      }
    }
    prevVel = { x: v.x, y: v.y, z: v.z };

    if (Math.abs(t.y - (c.y + BALL_RADIUS)) < 0.06 && canSink(t.x - c.x, t.z - c.z, length2(v.x, v.z))) {
      ball.setEnabled(false);
      strokes = Math.max(1, strokes);
      finishHole(strokes);
      setPhase("sunk");
      events.push({ type: "sunk", strokes });
      return;
    }

    if (t.y < -OUT_OF_BOUNDS_DEPTH) {
      strokes += PENALTY_STROKES;
      placeBall(lastRest);
      setPhase("aiming");
      events.push({ type: "out" });
      checkCap();
      return;
    }

    if (speed < REST_SPEED) {
      restTicks++;
      if (restTicks > REST_TICKS) {
        ball.setLinvel({ x: 0, y: 0, z: 0 }, true);
        ball.setAngvel({ x: 0, y: 0, z: 0 }, true);
        lastRest = { x: t.x, y: t.y, z: t.z };
        setPhase("aiming");
        events.push({ type: "stopped", distance: length2(t.x - c.x, t.z - c.z) });
        checkCap();
      }
    } else {
      restTicks = 0;
    }
  };

  startHole(0);

  return {
    course,
    physics,
    get tick() {
      return tick;
    },
    get phase() {
      return phase;
    },
    get phaseTicks() {
      return phaseTicks;
    },
    get holeIndex() {
      return holeIndex;
    },
    get strokes() {
      return strokes;
    },
    get scorecard() {
      return scorecard;
    },
    hole,
    tee,
    cup,
    shoot(vx, vz) {
      if (phase !== "aiming" || !isValidShotSpeed(vx, vz)) return false;
      ball.setLinvel({ x: vx, y: 0, z: vz }, true);
      shots.push({ tick, vx, vz });
      strokes += 1;
      restTicks = 0;
      prevVel = { x: 0, y: 0, z: 0 };
      setPhase("rolling");
      events.push({ type: "shot" });
      return true;
    },
    concede() {
      if (phase !== "aiming") return false;
      const cap = strokeCap(hole().par);
      strokes = cap;
      finishHole(cap);
      setPhase("sunk");
      ball.setEnabled(false);
      events.push({ type: "cap", strokes: cap });
      return true;
    },
    step() {
      if (phase === "finished") return;
      tick++;
      phaseTicks++;
      physics.step(tick);
      if (phase === "intro" && phaseTicks >= introTicks) setPhase("aiming");
      else if (phase === "rolling") stepRolling();
      else if (phase === "sunk" && phaseTicks >= SUNK_TICKS) {
        if (holeIndex + 1 < course.holes.length) startHole(holeIndex + 1);
        else {
          setPhase("finished");
          events.push({ type: "finished" });
        }
      }
    },
    takeEvents() {
      const out = events;
      events = [];
      return out;
    },
    proof: () => ({ version: SIM_VERSION, course: course.id, reducedMotion: options.reducedMotion, shots: shots.slice() }),
    dispose() {
      physics.dispose();
    },
  };
}

export type ReplayVerdict =
  | { ok: true; scorecard: HoleScore[]; strokes: number; toPar: number; ticks: number }
  | { ok: false; reason: "version" | "course" | "shot-rejected" | "unfinished" | "too-long" | "too-many-shots" };

export interface ReplayLimits {
  maxTicks: number;
  maxShots: number;
}

/** Rejoue une partie à partir de sa preuve ; la carte de score obtenue est la seule qui fasse foi. */
export function replayRound(R: Rapier, course: CourseDef, proof: RoundProof, limits: ReplayLimits): ReplayVerdict {
  if (proof.version !== SIM_VERSION) return { ok: false, reason: "version" };
  if (proof.course !== course.id) return { ok: false, reason: "course" };
  if (proof.shots.length > limits.maxShots) return { ok: false, reason: "too-many-shots" };

  const sim = createSimulation(R, course, { reducedMotion: proof.reducedMotion });
  try {
    let next = 0;
    while (sim.phase !== "finished") {
      if (sim.tick > limits.maxTicks) return { ok: false, reason: "too-long" };
      const shot = proof.shots[next];
      if (shot && shot.tick < sim.tick) return { ok: false, reason: "shot-rejected" };
      if (shot && shot.tick === sim.tick) {
        if (!sim.shoot(shot.vx, shot.vz)) return { ok: false, reason: "shot-rejected" };
        next++;
      } else if (!shot && sim.phase === "aiming") {
        return { ok: false, reason: "unfinished" };
      }
      sim.step();
      sim.takeEvents();
    }
    if (next !== proof.shots.length) return { ok: false, reason: "shot-rejected" };
    const t = totals(sim.scorecard);
    return { ok: true, scorecard: [...sim.scorecard], strokes: t.strokes, toPar: t.toPar, ticks: sim.tick };
  } finally {
    sim.dispose();
  }
}
