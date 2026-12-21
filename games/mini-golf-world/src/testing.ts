import type RAPIER_NS from "@dimforge/rapier3d-deterministic-compat";
import type { CourseDef } from "./course";
import { sinCos } from "./dmath";
import { MAX_SHOT_SPEED, MIN_SHOT_SPEED } from "./rules";
import { createSimulation, type RoundProof } from "./simulation";

function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Joueur automatique pour les tests : vise le trou avec du bruit et attend un délai aléatoire avant chaque tir. */
export function playBot(R: typeof RAPIER_NS, course: CourseDef, seed: number, reducedMotion = false): RoundProof {
  const rand = mulberry32(seed);
  const sim = createSimulation(R, course, { reducedMotion });
  let wait = Math.floor(rand() * 60);
  try {
    while (sim.phase !== "finished") {
      if (sim.tick > 120 * 60 * 20) throw new Error("bot stuck");
      if (sim.phase === "aiming" && wait-- <= 0) {
        const b = sim.physics.ball.translation();
        const c = sim.cup();
        const dx = c.x - b.x;
        const dz = c.z - b.z;
        const dist = Math.sqrt(dx * dx + dz * dz);
        const [s, co] = sinCos((rand() - 0.5) * 0.3);
        const speed = Math.min(MAX_SHOT_SPEED, Math.max(MIN_SHOT_SPEED, dist * 0.75 * (0.8 + rand() * 0.6)));
        const ux = dx / dist;
        const uz = dz / dist;
        if (!sim.shoot((ux * co - uz * s) * speed, (ux * s + uz * co) * speed)) throw new Error("bot shot refused");
        wait = Math.floor(rand() * 90);
      }
      sim.step();
    }
    return sim.proof();
  } finally {
    sim.dispose();
  }
}
