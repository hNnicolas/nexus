import { length2, quatFromCosSin } from "./dmath";

export type Vec2 = readonly [number, number];
export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];

export const FLOOR_THICKNESS = 0.3;
export const WALL_THICKNESS = 0.12;
export const WALL_HEIGHT = 0.22;
export const RAMP_THICKNESS = 0.3;

export interface FloorPiece {
  kind: "floor";
  min: Vec2;
  max: Vec2;
  y: number;
}

/** Rampe rectiligne : hauteur y0 du côté min de l'axe, y1 du côté max. */
export interface RampPiece {
  kind: "ramp";
  min: Vec2;
  max: Vec2;
  axis: "x" | "z";
  y0: number;
  y1: number;
}

export interface WallPiece {
  kind: "wall";
  from: Vec2;
  to: Vec2;
  base: number;
  height?: number;
}

export interface PostPiece {
  kind: "post";
  at: Vec2;
  radius: number;
  base: number;
}

export interface SpinnerPiece {
  kind: "spinner";
  at: Vec2;
  length: number;
  /** rad/s */
  speed: number;
  base: number;
}

export type Piece = FloorPiece | RampPiece | WallPiece | PostPiece | SpinnerPiece;

export interface HoleDef {
  id: string;
  name: string;
  par: number;
  /** Décalage monde (x, z) appliqué à toutes les coordonnées locales. */
  origin: Vec2;
  tee: Vec2;
  cup: Vec2;
  /** Cap initial de visée (radians, 0 = +z). Par défaut : vers le trou. */
  teeHeading?: number;
  pieces: readonly Piece[];
}

export type ThemeId = "tropical" | "forest" | "neon";

export interface CourseDef {
  id: string;
  name: string;
  /** Habillage visuel ; sans effet sur la simulation. Tropical par défaut. */
  theme?: ThemeId;
  holes: readonly HoleDef[];
}

function lane(x0: number, x1: number, z0: number, z1: number, y = 0): Piece[] {
  return [
    { kind: "floor", min: [x0, z0], max: [x1, z1], y },
    { kind: "wall", from: [x0, z0], to: [x0, z1], base: y },
    { kind: "wall", from: [x1, z0], to: [x1, z1], base: y },
  ];
}

export const TROPICAL_ISLAND: CourseDef = {
  id: "tropical-island",
  name: "Tropical Island",
  holes: [
    {
      id: "lagon",
      name: "Le Lagon",
      par: 2,
      origin: [-6, -3],
      tee: [0, 0.8],
      cup: [0, 8.1],
      pieces: [
        ...lane(-0.8, 0.8, 0, 9),
        { kind: "wall", from: [-0.8, 0], to: [0.8, 0], base: 0 },
        { kind: "wall", from: [-0.8, 9], to: [0.8, 9], base: 0 },
        { kind: "post", at: [0.32, 3.9], radius: 0.11, base: 0 },
        { kind: "post", at: [-0.34, 5.6], radius: 0.11, base: 0 },
      ],
    },
    {
      id: "virage",
      name: "Le Virage des Palmes",
      par: 3,
      origin: [-1, -4],
      tee: [0, 0.8],
      cup: [4.25, 5.6],
      teeHeading: 0,
      pieces: [
        { kind: "floor", min: [-0.8, 0], max: [0.8, 6.4], y: 0 },
        { kind: "floor", min: [0.8, 4.8], max: [5, 6.4], y: 0 },
        { kind: "wall", from: [-0.8, 0], to: [0.8, 0], base: 0 },
        { kind: "wall", from: [-0.8, 0], to: [-0.8, 6.4], base: 0 },
        { kind: "wall", from: [0.8, 0], to: [0.8, 4.8], base: 0 },
        { kind: "wall", from: [-0.8, 6.4], to: [5, 6.4], base: 0 },
        { kind: "wall", from: [0.8, 4.8], to: [5, 4.8], base: 0 },
        { kind: "wall", from: [5, 4.8], to: [5, 6.4], base: 0 },
        { kind: "wall", from: [-0.8, 5.7], to: [-0.1, 6.4], base: 0 },
        { kind: "post", at: [2.6, 5.25], radius: 0.13, base: 0 },
      ],
    },
    {
      id: "moulin",
      name: "Le Moulin du Récif",
      par: 3,
      origin: [1.5, 4.5],
      tee: [0, 0.7],
      cup: [0.45, 9.1],
      pieces: [
        ...lane(-0.8, 0.8, 0, 5),
        { kind: "wall", from: [-0.8, 0], to: [0.8, 0], base: 0 },
        { kind: "spinner", at: [0, 2.8], length: 1.3, speed: 1.4, base: 0 },
        { kind: "ramp", min: [-0.8, 5], max: [0.8, 7], axis: "z", y0: 0, y1: 0.5 },
        { kind: "wall", from: [-0.8, 5], to: [-0.8, 7], base: 0, height: 0.75 },
        { kind: "wall", from: [0.8, 5], to: [0.8, 7], base: 0, height: 0.75 },
        { kind: "floor", min: [-1.1, 7], max: [1.1, 10], y: 0.5 },
        { kind: "wall", from: [-1.1, 7], to: [-1.1, 10], base: 0.5 },
        { kind: "wall", from: [1.1, 7], to: [1.1, 10], base: 0.5 },
        { kind: "wall", from: [-1.1, 10], to: [1.1, 10], base: 0.5 },
        { kind: "wall", from: [-1.1, 7], to: [-0.8, 7], base: 0.5 },
        { kind: "wall", from: [0.8, 7], to: [1.1, 7], base: 0.5 },
      ],
    },
  ],
};

export const CORAL_REEF: CourseDef = {
  id: "coral-reef",
  name: "Récif de Corail",
  holes: [
    {
      id: "passe",
      name: "La Passe",
      par: 2,
      origin: [-7, -2],
      tee: [0, 0.8],
      cup: [0, 8.1],
      pieces: [
        ...lane(-1, 1, 0, 4),
        { kind: "wall", from: [-1, 0], to: [1, 0], base: 0 },
        { kind: "ramp", min: [-1, 4], max: [1, 6], axis: "z", y0: 0, y1: 0.4 },
        { kind: "wall", from: [-1, 4], to: [-1, 6], base: 0, height: 0.65 },
        { kind: "wall", from: [1, 4], to: [1, 6], base: 0, height: 0.65 },
        ...lane(-1, 1, 6, 9, 0.4),
        { kind: "wall", from: [-1, 9], to: [1, 9], base: 0.4 },
        { kind: "post", at: [-0.45, 7.2], radius: 0.1, base: 0.4 },
      ],
    },
    {
      id: "chicane",
      name: "La Chicane des Coraux",
      par: 3,
      origin: [-2.5, -6],
      tee: [0, 0.8],
      cup: [0, 9],
      pieces: [
        ...lane(-1.2, 1.2, 0, 10),
        { kind: "wall", from: [-1.2, 0], to: [1.2, 0], base: 0 },
        { kind: "wall", from: [-1.2, 10], to: [1.2, 10], base: 0 },
        { kind: "wall", from: [-1.2, 3.5], to: [0.35, 3.5], base: 0 },
        { kind: "wall", from: [1.2, 6.5], to: [-0.35, 6.5], base: 0 },
        { kind: "post", at: [0.75, 5], radius: 0.12, base: 0 },
      ],
    },
    {
      id: "moulins",
      name: "Les Deux Moulins",
      par: 3,
      origin: [2, 0],
      tee: [0, 0.8],
      cup: [0, 11.2],
      pieces: [
        ...lane(-0.8, 0.8, 0, 3, 0.5),
        { kind: "wall", from: [-0.8, 0], to: [0.8, 0], base: 0.5 },
        { kind: "ramp", min: [-0.8, 3], max: [0.8, 5], axis: "z", y0: 0.5, y1: 0 },
        { kind: "wall", from: [-0.8, 3], to: [-0.8, 5], base: 0, height: 0.75 },
        { kind: "wall", from: [0.8, 3], to: [0.8, 5], base: 0, height: 0.75 },
        ...lane(-0.8, 0.8, 5, 12),
        { kind: "wall", from: [-0.8, 12], to: [0.8, 12], base: 0 },
        { kind: "spinner", at: [0, 7], length: 1.3, speed: 1.1, base: 0 },
        { kind: "spinner", at: [0, 9.6], length: 1.3, speed: -1.7, base: 0 },
      ],
    },
  ],
};

export const ENCHANTED_FOREST: CourseDef = {
  id: "enchanted-forest",
  name: "Forêt Enchantée",
  theme: "forest",
  holes: [
    {
      id: "sentier",
      name: "Le Sentier des Lucioles",
      par: 2,
      origin: [-7, -1],
      tee: [0, 0.8],
      cup: [0, 7.2],
      pieces: [
        ...lane(-1.4, 1.4, 0, 8),
        { kind: "wall", from: [-1.4, 0], to: [1.4, 0], base: 0 },
        { kind: "wall", from: [-1.4, 8], to: [1.4, 8], base: 0 },
        { kind: "wall", from: [-0.5, 3], to: [0.5, 3], base: 0 },
        { kind: "wall", from: [-0.5, 5], to: [0.5, 5], base: 0 },
        { kind: "wall", from: [-0.5, 3], to: [-0.5, 5], base: 0 },
        { kind: "wall", from: [0.5, 3], to: [0.5, 5], base: 0 },
      ],
    },
    {
      id: "pont",
      name: "Le Pont des Fées",
      par: 3,
      origin: [-2.5, -6.5],
      tee: [0, 0.8],
      cup: [0, 8.6],
      pieces: [
        { kind: "floor", min: [-1, 0], max: [1, 3], y: 0 },
        { kind: "wall", from: [-1, 0], to: [1, 0], base: 0 },
        { kind: "wall", from: [-1, 0], to: [-1, 3], base: 0 },
        { kind: "wall", from: [1, 0], to: [1, 3], base: 0 },
        { kind: "wall", from: [-1, 3], to: [-0.35, 3], base: 0 },
        { kind: "wall", from: [0.35, 3], to: [1, 3], base: 0 },
        { kind: "floor", min: [-0.35, 3], max: [0.35, 6], y: 0 },
        { kind: "floor", min: [-1, 6], max: [1, 9.5], y: 0 },
        { kind: "wall", from: [-1, 6], to: [-0.35, 6], base: 0 },
        { kind: "wall", from: [0.35, 6], to: [1, 6], base: 0 },
        { kind: "wall", from: [-1, 6], to: [-1, 9.5], base: 0 },
        { kind: "wall", from: [1, 6], to: [1, 9.5], base: 0 },
        { kind: "wall", from: [-1, 9.5], to: [1, 9.5], base: 0 },
      ],
    },
    {
      id: "clairiere",
      name: "La Clairière",
      par: 3,
      origin: [1, 1],
      tee: [0, 0.8],
      cup: [5, 5.6],
      teeHeading: 0,
      pieces: [
        { kind: "floor", min: [-0.8, 0], max: [0.8, 6.4], y: 0 },
        { kind: "floor", min: [0.8, 4.8], max: [2.5, 6.4], y: 0 },
        { kind: "ramp", min: [2.5, 4.8], max: [4, 6.4], axis: "x", y0: 0, y1: 0.4 },
        { kind: "floor", min: [4, 4.8], max: [5.5, 6.4], y: 0.4 },
        { kind: "wall", from: [-0.8, 0], to: [0.8, 0], base: 0 },
        { kind: "wall", from: [-0.8, 0], to: [-0.8, 6.4], base: 0 },
        { kind: "wall", from: [0.8, 0], to: [0.8, 4.8], base: 0 },
        { kind: "wall", from: [-0.8, 6.4], to: [2.5, 6.4], base: 0 },
        { kind: "wall", from: [0.8, 4.8], to: [2.5, 4.8], base: 0 },
        { kind: "wall", from: [2.5, 6.4], to: [4, 6.4], base: 0, height: 0.65 },
        { kind: "wall", from: [2.5, 4.8], to: [4, 4.8], base: 0, height: 0.65 },
        { kind: "wall", from: [4, 6.4], to: [5.5, 6.4], base: 0.4 },
        { kind: "wall", from: [4, 4.8], to: [5.5, 4.8], base: 0.4 },
        { kind: "wall", from: [5.5, 4.8], to: [5.5, 6.4], base: 0.4 },
        { kind: "spinner", at: [0, 2.6], length: 1.3, speed: 1.2, base: 0 },
      ],
    },
  ],
};

export const NEON_CITY: CourseDef = {
  id: "neon-city",
  name: "Neon City",
  theme: "neon",
  holes: [
    {
      id: "boulevard",
      name: "Le Boulevard",
      par: 2,
      origin: [-7.5, -1],
      tee: [0, 0.8],
      cup: [0, 9.1],
      pieces: [
        ...lane(-1.2, 1.2, 0, 10),
        { kind: "wall", from: [-1.2, 0], to: [1.2, 0], base: 0 },
        { kind: "wall", from: [-1.2, 10], to: [1.2, 10], base: 0 },
        { kind: "post", at: [0, 3.6], radius: 0.13, base: 0 },
        { kind: "post", at: [-0.6, 5.1], radius: 0.13, base: 0 },
        { kind: "post", at: [0.6, 5.1], radius: 0.13, base: 0 },
        { kind: "post", at: [0, 6.6], radius: 0.13, base: 0 },
      ],
    },
    {
      id: "echangeur",
      name: "L'Échangeur",
      par: 3,
      origin: [-3, -6.5],
      tee: [0, 0.8],
      cup: [0, 10.2],
      pieces: [
        ...lane(-0.8, 0.8, 0, 2.5),
        { kind: "wall", from: [-0.8, 0], to: [0.8, 0], base: 0 },
        { kind: "ramp", min: [-0.8, 2.5], max: [0.8, 4.5], axis: "z", y0: 0, y1: 0.6 },
        { kind: "wall", from: [-0.8, 2.5], to: [-0.8, 4.5], base: 0, height: 0.85 },
        { kind: "wall", from: [0.8, 2.5], to: [0.8, 4.5], base: 0, height: 0.85 },
        ...lane(-0.8, 0.8, 4.5, 6.5, 0.6),
        { kind: "ramp", min: [-0.8, 6.5], max: [0.8, 8.5], axis: "z", y0: 0.6, y1: 0 },
        { kind: "wall", from: [-0.8, 6.5], to: [-0.8, 8.5], base: 0, height: 0.85 },
        { kind: "wall", from: [0.8, 6.5], to: [0.8, 8.5], base: 0, height: 0.85 },
        ...lane(-0.8, 0.8, 8.5, 11),
        { kind: "wall", from: [-0.8, 11], to: [0.8, 11], base: 0 },
      ],
    },
    {
      id: "epingle",
      name: "L'Épingle",
      par: 3,
      origin: [2.5, 1],
      tee: [-1, 0.8],
      cup: [1, 2.7],
      teeHeading: 0,
      pieces: [
        { kind: "floor", min: [-1.8, 0], max: [-0.2, 7], y: 0 },
        { kind: "floor", min: [-1.8, 7], max: [1.8, 8.6], y: 0 },
        { kind: "floor", min: [0.2, 2], max: [1.8, 7], y: 0 },
        { kind: "wall", from: [-1.8, 0], to: [-1.8, 8.6], base: 0 },
        { kind: "wall", from: [-1.8, 0], to: [-0.2, 0], base: 0 },
        { kind: "wall", from: [-0.2, 0], to: [-0.2, 7], base: 0 },
        { kind: "wall", from: [-0.2, 7], to: [0.2, 7], base: 0 },
        { kind: "wall", from: [0.2, 2], to: [0.2, 7], base: 0 },
        { kind: "wall", from: [0.2, 2], to: [1.8, 2], base: 0 },
        { kind: "wall", from: [1.8, 2], to: [1.8, 8.6], base: 0 },
        { kind: "wall", from: [-1.8, 8.6], to: [1.8, 8.6], base: 0 },
        { kind: "spinner", at: [0, 7.8], length: 1.3, speed: 1.3, base: 0 },
      ],
    },
  ],
};

/** Parcours jouables, dans l'ordre d'affichage. Le premier est celui par défaut. */
export const COURSES: readonly CourseDef[] = [TROPICAL_ISLAND, CORAL_REEF, ENCHANTED_FOREST, NEON_CITY];

export function getCourse(id: string | null | undefined): CourseDef | undefined {
  return COURSES.find((c) => c.id === id);
}

export function coursePar(course: CourseDef): number {
  return course.holes.reduce((n, h) => n + h.par, 0);
}

export function toWorld(hole: HoleDef, [x, z]: Vec2): [number, number] {
  return [x + hole.origin[0], z + hole.origin[1]];
}

function inside(p: Vec2, min: Vec2, max: Vec2): boolean {
  return p[0] >= min[0] && p[0] <= max[0] && p[1] >= min[1] && p[1] <= max[1];
}

/** Hauteur de la surface jouable en un point local, null hors piste. */
export function surfaceHeight(hole: HoleDef, p: Vec2): number | null {
  let best: number | null = null;
  for (const piece of hole.pieces) {
    let h: number | null = null;
    if (piece.kind === "floor" && inside(p, piece.min, piece.max)) h = piece.y;
    if (piece.kind === "ramp" && inside(p, piece.min, piece.max)) {
      const i = piece.axis === "x" ? 0 : 1;
      const t = (p[i] - piece.min[i]) / (piece.max[i] - piece.min[i]);
      h = piece.y0 + (piece.y1 - piece.y0) * t;
    }
    if (h !== null && (best === null || h > best)) best = h;
  }
  return best;
}

export interface BoxTransform {
  center: Vec3;
  /** Demi-dimensions locales (x, y, z). */
  half: Vec3;
  rotation: Quat;
}

const IDENTITY: Quat = [0, 0, 0, 1];

/** Transformations partagées par la physique et le rendu : la géométrie visible est exactement la géométrie de collision. */
export function floorBox(hole: HoleDef, f: FloorPiece): BoxTransform {
  const [x0, z0] = toWorld(hole, f.min);
  const [x1, z1] = toWorld(hole, f.max);
  return {
    center: [(x0 + x1) / 2, f.y - FLOOR_THICKNESS / 2, (z0 + z1) / 2],
    half: [(x1 - x0) / 2, FLOOR_THICKNESS / 2, (z1 - z0) / 2],
    rotation: IDENTITY,
  };
}

export function rampBox(hole: HoleDef, r: RampPiece): BoxTransform {
  const [x0, z0] = toWorld(hole, r.min);
  const [x1, z1] = toWorld(hole, r.max);
  const rise = r.y1 - r.y0;
  const midY = (r.y0 + r.y1) / 2;
  const t = RAMP_THICKNESS / 2;
  if (r.axis === "z") {
    const run = z1 - z0;
    const len = length2(run, rise);
    const cos = run / len;
    const sin = -rise / len;
    const n: Vec3 = [0, cos, sin];
    return {
      center: [(x0 + x1) / 2 - n[0] * t, midY - n[1] * t, (z0 + z1) / 2 - n[2] * t],
      half: [(x1 - x0) / 2, t, len / 2],
      rotation: quatFromCosSin([1, 0, 0], cos, sin),
    };
  }
  const run = x1 - x0;
  const len = length2(run, rise);
  const cos = run / len;
  const sin = rise / len;
  const n: Vec3 = [-sin, cos, 0];
  return {
    center: [(x0 + x1) / 2 - n[0] * t, midY - n[1] * t, (z0 + z1) / 2 - n[2] * t],
    half: [len / 2, t, (z1 - z0) / 2],
    rotation: quatFromCosSin([0, 0, 1], cos, sin),
  };
}

export function wallBox(hole: HoleDef, w: WallPiece): BoxTransform {
  const [x0, z0] = toWorld(hole, w.from);
  const [x1, z1] = toWorld(hole, w.to);
  const dx = x1 - x0;
  const dz = z1 - z0;
  const height = w.height ?? WALL_HEIGHT;
  const len = length2(dx, dz);
  return {
    center: [(x0 + x1) / 2, w.base + height / 2, (z0 + z1) / 2],
    half: [(len + WALL_THICKNESS) / 2, height / 2, WALL_THICKNESS / 2],
    rotation: quatFromCosSin([0, 1, 0], dx / len, -dz / len),
  };
}

export interface Bounds {
  min: [number, number];
  max: [number, number];
}

export function holeBounds(hole: HoleDef): Bounds {
  const min: [number, number] = [Infinity, Infinity];
  const max: [number, number] = [-Infinity, -Infinity];
  for (const piece of hole.pieces) {
    const pts: Vec2[] =
      piece.kind === "floor" || piece.kind === "ramp"
        ? [piece.min, piece.max]
        : piece.kind === "wall"
          ? [piece.from, piece.to]
          : [piece.at];
    for (const p of pts) {
      const [x, z] = toWorld(hole, p);
      min[0] = Math.min(min[0], x);
      min[1] = Math.min(min[1], z);
      max[0] = Math.max(max[0], x);
      max[1] = Math.max(max[1], z);
    }
  }
  return { min, max };
}
