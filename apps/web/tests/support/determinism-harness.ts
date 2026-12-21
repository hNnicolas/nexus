import { COURSES, loadRapier, replayRound } from "@nexus/mini-golf-world/headless";
import { playBot } from "@nexus/mini-golf-world/testing";

/** Même code dans Node et dans chaque moteur de navigateur : le moindre écart de physique change les tirs du bot. */
(globalThis as { nexusDeterminism?: unknown }).nexusDeterminism = async (seeds: number[]) => {
  const R = await loadRapier();
  return COURSES.flatMap((course) =>
    seeds.map((seed) => {
      const proof = playBot(R, course, seed);
      const verdict = replayRound(R, course, proof, { maxTicks: Infinity, maxShots: Infinity });
      return { course: course.id, seed, shots: proof.shots, verdict };
    }),
  );
};
