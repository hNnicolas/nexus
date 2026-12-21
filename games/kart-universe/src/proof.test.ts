import { describe, expect, it } from "vitest";
import { AI_PROFILES, aiInput } from "./ai";
import { createRecorder, replayTimeTrial, type TimeTrialProof } from "./proof";
import { COUNTDOWN_TICKS, SIM_VERSION, createRace } from "./race";
import { AURORA_LOOP } from "./tracks";

const LIMITS = { maxTicks: 60 * 60 * 10, maxInputs: 20_000 };

function record(drift: boolean): { proof: TimeTrialProof; ticks: number } {
  const race = createRace(AURORA_LOOP, { karts: 1 });
  const rec = createRecorder();
  while (race.phase !== "finished") {
    const input = { ...aiInput(race, 0, AI_PROFILES[0]!), drift: drift && Math.floor(race.tick / 45) % 3 === 1 };
    rec.record(race.tick, input);
    race.step([input]);
  }
  return { proof: { version: SIM_VERSION, track: AURORA_LOOP.id, inputs: rec.inputs() }, ticks: race.karts[0]!.finishTick! - COUNTDOWN_TICKS };
}

describe("time trial proof", () => {
  it("replays a recorded run to the exact same time", () => {
    for (const drift of [false, true]) {
      const { proof, ticks } = record(drift);
      const verdict = replayTimeTrial(AURORA_LOOP, JSON.parse(JSON.stringify(proof)) as TimeTrialProof, LIMITS);
      expect(verdict).toMatchObject({ ok: true, ticks });
    }
  });

  it("rejects tampered or incomplete proofs", () => {
    const { proof } = record(false);
    const bad = (p: Partial<TimeTrialProof>) => replayTimeTrial(AURORA_LOOP, { ...proof, ...p }, LIMITS);
    expect(bad({ version: SIM_VERSION + 1 })).toEqual({ ok: false, reason: "version" });
    expect(bad({ track: "nope" })).toEqual({ ok: false, reason: "track" });
    expect(bad({ inputs: [{ tick: 0, throttle: 1, steer: 99, drift: false }] })).toEqual({ ok: false, reason: "input" });
    expect(bad({ inputs: [proof.inputs[1]!, proof.inputs[0]!] })).toEqual({ ok: false, reason: "input" });
    expect(bad({ inputs: proof.inputs.slice(0, 3) })).toMatchObject({ ok: false });
    expect(replayTimeTrial(AURORA_LOOP, proof, { ...LIMITS, maxInputs: 2 })).toEqual({ ok: false, reason: "too-many-inputs" });
  });
});
