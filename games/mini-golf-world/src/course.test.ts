import { beforeAll, describe, expect, it } from "vitest";
import { COURSES, getCourse, holeBounds, type CourseDef } from "./course";
import { loadRapier } from "./physics";
import { createSimulation, replayRound } from "./simulation";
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

/** Solutions trouvées par une recherche sur grille : elles garantissent que chaque trou se joue dans le par. */
const REFERENCE_LINES: Record<string, Record<string, [number, number][]>> = {
  "coral-reef": {
    passe: [[5.553473382038646, 4.261330003061045], [2.8701257427381734, 6.929096493834651]],
    chicane: [[3.4999999999999996, 6.062177826491071], [-7.931558890990484, 1.0442095377604101], [0.32631548055012893, 2.478612153434526]],
    moulins: [[-2.4874423103730825, -6.005216961323365], [0.7653668647301796, 1.8477590650225735]],
  },
  "enchanted-forest": {
    sentier: [[-3.7500000000000036, 6.495190528383288], [0.3915785766601547, 2.974334584121431]],
    pont: [[0, 8], [0, 1]],
    clairiere: [[5.629165124598851, 3.250000000000001], [-6.928203230275509, 4.000000000000001], [5.54327719506772, 2.296100594190539]],
  },
  "neon-city": {
    boulevard: [[2.070552360820166, 7.7274066103125465], [2.2499999999999996, 3.897114317029974]],
    echangeur: [[0, 8], [0, 0.5]],
    epingle: [[0.8484202494303352, 6.4443915989297675], [0.7764571353075622, 2.897777478867205], [3.6525685740523253, -4.7601200417474105]],
  },
};

const referenceCases = COURSES.flatMap((c) =>
  REFERENCE_LINES[c.id] ? c.holes.map((h) => [`${c.id}/${h.id}`, h, REFERENCE_LINES[c.id]![h.id]!] as const) : [],
);

describe("reference lines", () => {
  it.each(referenceCases)("%s can be holed within par", (_name, hole, line) => {
    const course: CourseDef = { id: "single", name: "single", holes: [hole] };
    const sim = createSimulation(R, course, { reducedMotion: true });
    // Lu via une fonction : la phase change à chaque pas, TypeScript ne doit pas la figer.
    const phase = () => sim.phase;
    try {
      for (const [vx, vz] of line) {
        while (phase() !== "aiming" && phase() !== "finished") sim.step();
        expect(sim.shoot(vx, vz)).toBe(true);
        sim.step();
        while (phase() === "rolling") sim.step();
      }
      expect(sim.scorecard[0]!.strokes).not.toBeNull();
      expect(sim.scorecard[0]!.strokes!).toBeLessThanOrEqual(hole.par);
    } finally {
      sim.dispose();
    }
  });

  it("cover every course except the original island", () => {
    expect(COURSES.filter((c) => !REFERENCE_LINES[c.id]).map((c) => c.id)).toEqual(["tropical-island"]);
  });
});
