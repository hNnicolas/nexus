import { COUNTDOWN_TICKS, IDLE, SIM_VERSION, STEER_STEPS, createRace, type KartInput } from "./race";
import type { TrackDef } from "./track";

/** Changement d'entrée appliqué au step lancé quand la course est au tick `tick`. */
export interface InputChange extends KartInput {
  tick: number;
}

export interface TimeTrialProof {
  version: number;
  track: string;
  inputs: InputChange[];
}

export type TimeTrialVerdict =
  | { ok: true; ticks: number; bestLapTicks: number }
  | { ok: false; reason: "version" | "track" | "input" | "unfinished" | "too-long" | "too-many-inputs" };

export interface TimeTrialLimits {
  maxTicks: number;
  maxInputs: number;
}

/** N'enregistre que les changements : une course de 3 tours tient en quelques centaines d'entrées. */
export function createRecorder() {
  const inputs: InputChange[] = [];
  let last: KartInput = IDLE;
  return {
    record(tick: number, input: KartInput) {
      if (input.throttle === last.throttle && input.steer === last.steer && input.drift === last.drift) return;
      last = { throttle: input.throttle, steer: input.steer, drift: input.drift };
      inputs.push({ tick, ...last });
    },
    inputs: () => inputs.slice(),
  };
}

function validInput(c: InputChange): boolean {
  return (
    Number.isInteger(c.tick) &&
    (c.throttle === -1 || c.throttle === 0 || c.throttle === 1) &&
    Number.isInteger(c.steer) &&
    Math.abs(c.steer) <= STEER_STEPS &&
    typeof c.drift === "boolean"
  );
}

/** Rejoue un contre-la-montre ; le temps obtenu est le seul qui fasse foi. */
export function replayTimeTrial(def: TrackDef, proof: TimeTrialProof, limits: TimeTrialLimits): TimeTrialVerdict {
  if (proof.version !== SIM_VERSION) return { ok: false, reason: "version" };
  if (proof.track !== def.id) return { ok: false, reason: "track" };
  if (proof.inputs.length > limits.maxInputs) return { ok: false, reason: "too-many-inputs" };
  for (let i = 0; i < proof.inputs.length; i++) {
    const c = proof.inputs[i]!;
    if (!validInput(c) || (i > 0 && c.tick <= proof.inputs[i - 1]!.tick) || c.tick < 0) return { ok: false, reason: "input" };
  }
  const race = createRace(def, { karts: 1 });
  let next = 0;
  let input: KartInput = IDLE;
  while (race.phase !== "finished") {
    if (race.tick > limits.maxTicks) return { ok: false, reason: "too-long" };
    const c = proof.inputs[next];
    if (c && c.tick === race.tick) {
      input = { throttle: c.throttle, steer: c.steer, drift: c.drift };
      next++;
    }
    race.step([input]);
  }
  const k = race.karts[0]!;
  if (next !== proof.inputs.length || k.finishTick === null || k.bestLapTicks === null) return { ok: false, reason: "unfinished" };
  return { ok: true, ticks: k.finishTick - COUNTDOWN_TICKS, bestLapTicks: k.bestLapTicks };
}
