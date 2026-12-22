import type { WalkGrid } from "../sim";
import { findPath, nearestWalkable } from "./pathfind";

type Point = { x: number; z: number };

/** Déplacement d'un PNJ ou d'un animal le long d'un chemin A* ; recalcule le chemin s'il est bloqué. */
export interface Walker {
  x: number;
  z: number;
  heading: number;
  speed: number;
  path: Point[];
  goal: Point | null;
  moving: boolean;
}

export function createWalker(grid: WalkGrid, at: Point, speed: number): Walker {
  const p = nearestWalkable(grid, at) ?? at;
  return { x: p.x, z: p.z, heading: 0, speed, path: [], goal: null, moving: false };
}

/** Fixe une destination ; renvoie false si elle est inaccessible. */
export function walkTo(grid: WalkGrid, w: Walker, to: Point): boolean {
  const goal = nearestWalkable(grid, to);
  if (!goal) return false;
  if (w.goal && Math.hypot(w.goal.x - goal.x, w.goal.z - goal.z) < 0.5 && w.path.length) return true;
  const path = findPath(grid, w, goal);
  w.goal = goal;
  w.path = path ?? [];
  return !!path;
}

export function stepWalker(w: Walker, dt: number, speed = w.speed): boolean {
  const next = w.path[0];
  if (!next) {
    w.moving = false;
    return false;
  }
  const dx = next.x - w.x;
  const dz = next.z - w.z;
  const d = Math.hypot(dx, dz);
  const step = speed * dt;
  if (d <= step) {
    w.x = next.x;
    w.z = next.z;
    w.path.shift();
  } else {
    w.x += (dx / d) * step;
    w.z += (dz / d) * step;
  }
  const want = Math.atan2(dx, dz);
  const delta = Math.atan2(Math.sin(want - w.heading), Math.cos(want - w.heading));
  w.heading += Math.max(-8 * dt, Math.min(8 * dt, delta));
  w.moving = true;
  return true;
}
