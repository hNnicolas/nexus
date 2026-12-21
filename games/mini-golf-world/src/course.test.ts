import { beforeAll, describe, expect, it } from "vitest";
import { COURSES, getCourse, holeBounds } from "./course";
import { loadRapier } from "./physics";
import { replayRound } from "./simulation";
import { playBot } from "./testing";

type Rapier = Awaited<ReturnType<typeof loadRapier>>;
let R: Rapier;

beforeAll(async () => {
  R = await loadRapier();
});

/** Rayon utile de l'île, marge comprise : un trou au-delà tomberait dans le lagon. */
const ISLAND = { x: -1, z: 4.5, radius: 13.5 };

describe("courses", () => {
  it("have unique ids and resolve by id", () => {
    expect(new Set(COURSES.map((c) => c.id)).size).toBe(COURSES.length);
    for (const c of COURSES) expect(getCourse(c.id)).toBe(c);
    expect(getCourse("inconnu")).toBeUndefined();
    expect(getCourse(null)).toBeUndefined();
  });

  it.each(COURSES.map((c) => [c.id, c] as const))("%s fits on the island", (_id, course) => {
    for (const hole of course.holes) {
      const b = holeBounds(hole);
      for (const [x, z] of [b.min, b.max, [b.min[0], b.max[1]], [b.max[0], b.min[1]]] as const) {
        expect(Math.hypot(x - ISLAND.x, z - ISLAND.z), `${hole.id} (${x}, ${z})`).toBeLessThan(ISLAND.radius);
      }
    }
  });

  it.each(COURSES.map((c) => [c.id, c] as const))("%s can be finished by a bot and replayed", (_id, course) => {
    for (const seed of [2, 9]) {
      const verdict = replayRound(R, course, playBot(R, course, seed), { maxTicks: 120 * 60 * 20, maxShots: 60 });
      expect(verdict.ok).toBe(true);
    }
  });
});
