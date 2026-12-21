import { SIM_HZ, TROPICAL_ISLAND, strokeCap, type CourseDef } from "@nexus/mini-golf-world/headless";
import type { GameSlug } from "@nexus/shared-types";

export interface RankedTrack {
  game: GameSlug;
  track: string;
  order: "asc" | "desc";
  course: CourseDef;
  /** Coups maximum d'une partie : au-delà, la preuve est forcément fausse. */
  maxShots: number;
}

const golf = (course: CourseDef): RankedTrack => ({
  game: "mini-golf-world",
  track: course.id,
  order: "asc",
  course,
  maxShots: course.holes.reduce((n, h) => n + strokeCap(h.par), 0),
});

const TRACKS = [golf(TROPICAL_ISLAND)];

export function findTrack(game: string, track: string): RankedTrack | null {
  return TRACKS.find((t) => t.game === game && t.track === track) ?? null;
}

/** Plafond absolu d'une partie, quel que soit le temps écoulé. */
export const MAX_RUN_TICKS = 30 * 60 * SIM_HZ;

/**
 * La simulation ne peut pas avancer plus vite que le temps réel (une pause gèle les ticks) :
 * une preuve qui contient plus de ticks que le temps écoulé depuis l'ouverture est refusée.
 */
export function tickBudget(elapsedMs: number): number {
  return Math.min(MAX_RUN_TICKS, Math.floor((elapsedMs / 1000) * SIM_HZ * 1.05) + 2 * SIM_HZ);
}
