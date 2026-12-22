import { cellOf, type WalkGrid } from "../sim";

export const WALK_SPEED = 4.2;
export const RUN_SPEED = 7.4;
export const BOOST_SPEED = 9.5;
const ACCEL = 28;
const DECEL = 36;
const TURN_RATE = 12;
const GRAVITY = 22;
const JUMP_SPEED = 7.2;
/** Marche franchissable au sol ; en l'air, on peut se poser jusqu'à cette hauteur au-dessus des pieds. */
const STEP = 0.5;

export interface Body {
  x: number;
  z: number;
  y: number;
  vx: number;
  vz: number;
  vy: number;
  heading: number;
  grounded: boolean;
}

export interface Move {
  /** Direction voulue dans le monde, longueur ≤ 1. */
  dx: number;
  dz: number;
  run: boolean;
  jump: boolean;
  boost: boolean;
}

export type BodyEvent = "jump" | "land";

const ground = (grid: WalkGrid, x: number, z: number): number | null => {
  const i = cellOf(grid, x, z);
  return i >= 0 && grid.walk[i] === 1 ? grid.height[i]! : null;
};

export function createBody(grid: WalkGrid, x: number, z: number): Body {
  return { x, z, y: ground(grid, x, z) ?? 0, vx: 0, vz: 0, vy: 0, heading: 0, grounded: true };
}

/**
 * Contrôleur de personnage sur la grille praticable : accélération, décélération, saut et gravité, glissement le long des murs.
 * Le personnage ne quitte jamais les cases praticables : murs, eau et toits restent hors d'atteinte, même en sautant.
 */
export function stepBody(grid: WalkGrid, b: Body, m: Move, dt: number): BodyEvent[] {
  const events: BodyEvent[] = [];
  const max = m.boost ? BOOST_SPEED : m.run ? RUN_SPEED : WALK_SPEED;
  const len = Math.min(1, Math.hypot(m.dx, m.dz));
  const tx = len > 0.05 ? (m.dx / Math.hypot(m.dx, m.dz)) * len * max : 0;
  const tz = len > 0.05 ? (m.dz / Math.hypot(m.dx, m.dz)) * len * max : 0;
  const rate = (len > 0.05 ? ACCEL : DECEL) * (b.grounded ? 1 : 0.45) * dt;
  const ex = tx - b.vx;
  const ez = tz - b.vz;
  const el = Math.hypot(ex, ez);
  if (el <= rate) {
    b.vx = tx;
    b.vz = tz;
  } else {
    b.vx += (ex / el) * rate;
    b.vz += (ez / el) * rate;
  }
  if (len > 0.05) {
    const want = Math.atan2(tx, tz);
    const delta = Math.atan2(Math.sin(want - b.heading), Math.cos(want - b.heading));
    b.heading += Math.max(-TURN_RATE * dt, Math.min(TURN_RATE * dt, delta));
  }

  const fits = (x: number, z: number) => {
    const h = ground(grid, x, z);
    return h !== null && h <= b.y + STEP;
  };
  const nx = b.x + b.vx * dt;
  const nz = b.z + b.vz * dt;
  if (fits(nx, nz)) {
    b.x = nx;
    b.z = nz;
  } else if (fits(nx, b.z)) {
    b.x = nx;
    b.vz = 0;
  } else if (fits(b.x, nz)) {
    b.z = nz;
    b.vx = 0;
  } else {
    b.vx = 0;
    b.vz = 0;
  }

  if (m.jump && b.grounded) {
    b.vy = JUMP_SPEED;
    b.grounded = false;
    events.push("jump");
  }
  const floor = ground(grid, b.x, b.z) ?? b.y;
  if (b.grounded) {
    // Descente d'une marche : on suit le sol ; une vraie chute fait décoller.
    if (floor < b.y - STEP) b.grounded = false;
    else b.y = floor;
  }
  if (!b.grounded) {
    b.vy -= GRAVITY * dt;
    b.y += b.vy * dt;
    if (b.y <= floor) {
      b.y = floor;
      b.vy = 0;
      b.grounded = true;
      events.push("land");
    }
  }
  return events;
}

export const speedOf = (b: Body) => Math.hypot(b.vx, b.vz);
