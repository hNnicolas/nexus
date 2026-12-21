import { AI_PROFILES, SIM_VERSION, TRACKS, aiInput, createRace, createRecorder, replayTimeTrial } from "@nexus/kart-universe/headless";
import { COURSES, loadRapier, replayRound } from "@nexus/mini-golf-world/headless";
import { playBot } from "@nexus/mini-golf-world/testing";

/** Course complète de karts IA avec un joueur qui drifte par intermittence, puis rejeu de son contre-la-montre. */
function kartRace(seed: number) {
  return TRACKS.map((track) => {
    const race = createRace(track, { karts: 4 });
    const rec = createRecorder();
    while (race.phase !== "finished") {
      const inputs = race.karts.map((_, i) => aiInput(race, i, AI_PROFILES[(i + seed) % AI_PROFILES.length]!));
      inputs[0] = { ...inputs[0]!, drift: Math.floor(race.tick / (40 + seed)) % 3 === 1 };
      rec.record(race.tick, inputs[0]);
      race.step(inputs);
    }
    const solo = replayTimeTrial(track, { version: SIM_VERSION, track: track.id, inputs: rec.inputs() }, { maxTicks: 60 * 60 * 10, maxInputs: 50_000 });
    return { track: track.id, seed, karts: race.karts, solo };
  });
}

/** Même code dans Node et dans chaque moteur de navigateur : le moindre écart de physique change les trajectoires. */
(globalThis as { nexusDeterminism?: unknown }).nexusDeterminism = async (seeds: number[]) => {
  const R = await loadRapier();
  const golf = COURSES.flatMap((course) =>
    seeds.map((seed) => {
      const proof = playBot(R, course, seed);
      const verdict = replayRound(R, course, proof, { maxTicks: Infinity, maxShots: Infinity });
      return { course: course.id, seed, shots: proof.shots, verdict };
    }),
  );
  return { golf, kart: seeds.flatMap(kartRace) };
};
