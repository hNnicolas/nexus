import { beforeAll, describe, expect, it } from "vitest";
import { TROPICAL_ISLAND } from "./course";
import { sinCos } from "./dmath";
import { playBot as bot } from "./testing";
import { loadRapier } from "./physics";
import { MAX_SHOT_SPEED, MIN_SHOT_SPEED } from "./rules";
import { createSimulation, replayRound, type RoundProof } from "./simulation";

type Rapier = Awaited<ReturnType<typeof loadRapier>>;
let R: Rapier;
const LIMITS = { maxTicks: 120 * 60 * 20, maxShots: 60 };

beforeAll(async () => {
  R = await loadRapier();
});

const playBot = (seed: number, reducedMotion = false) => bot(R, TROPICAL_ISLAND, seed, reducedMotion);

describe("simulation", () => {
  it("replays a recorded round to the exact same scorecard", () => {
    for (const seed of [1, 7, 42]) {
      const proof = playBot(seed);
      const first = replayRound(R, TROPICAL_ISLAND, proof, LIMITS);
      const second = replayRound(R, TROPICAL_ISLAND, JSON.parse(JSON.stringify(proof)) as RoundProof, LIMITS);
      expect(first.ok).toBe(true);
      expect(second).toEqual(first);
      if (first.ok) expect(first.scorecard.every((h) => h.strokes !== null)).toBe(true);
    }
  });

  it("starts aiming immediately in reduced motion", () => {
    const sim = createSimulation(R, TROPICAL_ISLAND, { reducedMotion: true });
    expect(sim.phase).toBe("aiming");
    sim.dispose();
    expect(replayRound(R, TROPICAL_ISLAND, playBot(3, true), LIMITS).ok).toBe(true);
  });

  it("rejects shots outside the aiming phase or above the speed cap", () => {
    const sim = createSimulation(R, TROPICAL_ISLAND, { reducedMotion: false });
    expect(sim.phase).toBe("intro");
    expect(sim.shoot(0, 1)).toBe(false);
    while (sim.phase !== "aiming") sim.step();
    expect(sim.shoot(0, MAX_SHOT_SPEED * 1.01)).toBe(false);
    expect(sim.shoot(0, Number.NaN)).toBe(false);
    expect(sim.shoot(0, MIN_SHOT_SPEED)).toBe(true);
    sim.dispose();
  });

  it("rejects forged or truncated proofs", () => {
    const proof = playBot(11);
    const early = { ...proof, shots: [{ tick: 0, vx: 0, vz: 2 }, ...proof.shots] };
    expect(replayRound(R, TROPICAL_ISLAND, early, LIMITS)).toEqual({ ok: false, reason: "shot-rejected" });
    expect(replayRound(R, TROPICAL_ISLAND, { ...proof, shots: proof.shots.slice(0, 2) }, LIMITS)).toEqual({
      ok: false,
      reason: "unfinished",
    });
    expect(replayRound(R, TROPICAL_ISLAND, { ...proof, version: 0 }, LIMITS)).toEqual({ ok: false, reason: "version" });
    expect(replayRound(R, TROPICAL_ISLAND, proof, { ...LIMITS, maxTicks: 100 })).toEqual({ ok: false, reason: "too-long" });
  });
});

describe("dmath", () => {
  it("matches Math.sin / Math.cos closely", () => {
    for (const x of [-7.3, -1, 0, 0.4, 1.5707963267948966, 3, 12.6, 1260.5]) {
      const [s, c] = sinCos(x);
      expect(s).toBeCloseTo(Math.sin(x), 12);
      expect(c).toBeCloseTo(Math.cos(x), 12);
    }
  });
});
