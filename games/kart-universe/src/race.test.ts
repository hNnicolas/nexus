import { describe, expect, it } from "vitest";
import { AI_PROFILES, aiInput } from "./ai";
import { COUNTDOWN_TICKS, IDLE, createRace, type KartInput, type Race, type RaceEvent } from "./race";
import { buildTrack, project } from "./track";
import { AURORA_LOOP } from "./tracks";

function run(race: Race, input: (race: Race) => KartInput[], maxTicks = 60 * 400): RaceEvent[] {
  const log: RaceEvent[] = [];
  while (race.phase !== "finished" && race.tick < maxTicks) {
    race.step(input(race));
    log.push(...race.takeEvents());
  }
  return log;
}

const allAi = (race: Race) => race.karts.map((_, i) => aiInput(race, i, AI_PROFILES[i]!));

describe("track", () => {
  it("samples a closed centerline and projects its own points onto it", () => {
    const t = buildTrack(AURORA_LOOP);
    expect(t.length).toBeGreaterThan(600);
    for (let i = 0; i < t.count; i += 37) {
      const p = project(t, t.x[i]!, t.z[i]!);
      expect(Math.abs(p.offset)).toBeLessThan(1e-9);
      expect(p.s).toBeCloseTo(t.s[i]!, 6);
    }
    const right = project(t, t.x[10]! + -t.tz[10]! * 3, t.z[10]! + t.tx[10]! * 3);
    expect(right.offset).toBeCloseTo(3, 3);
  });
});

describe("race", () => {
  it("holds everyone on the grid during the countdown", () => {
    const race = createRace(AURORA_LOOP, { karts: 3 });
    const before = race.karts.map((k) => [k.x, k.z]);
    for (let t = 1; t < COUNTDOWN_TICKS; t++) race.step(race.karts.map(() => ({ throttle: 1, steer: 8, drift: true })));
    expect(race.phase).toBe("countdown");
    expect(race.karts.map((k) => [k.x, k.z])).toEqual(before);
  });

  it("lets the AI field finish every lap cleanly, ranked by finishing order", () => {
    const race = createRace(AURORA_LOOP, { karts: 5 });
    const log = run(race, allAi);
    expect(race.phase).toBe("finished");
    const finishes = log.filter((e) => e.type === "finish");
    expect(finishes).toHaveLength(5);
    expect(race.standings()).toEqual(finishes.map((e) => e.kart));
    for (const k of race.karts) {
      expect(k.lap).toBe(AURORA_LOOP.laps + 1);
      expect(k.wallHits).toBe(0);
      // Un tour en 25 à 40 s : l'IA roule vite sans être irréaliste.
      expect(k.bestLapTicks! / 60).toBeGreaterThan(25);
      expect(k.bestLapTicks! / 60).toBeLessThan(40);
    }
  });

  it("is a pure function of its inputs", () => {
    const script = (race: Race): KartInput[] => {
      const inputs = allAi(race);
      // Un joueur qui drifte par intermittence : exerce le drift et les turbos.
      const phase = Math.floor(race.tick / 50) % 4;
      inputs[0] = { ...inputs[0]!, drift: phase === 1 || phase === 2 };
      return inputs;
    };
    const a = createRace(AURORA_LOOP, { karts: 4 });
    const b = createRace(AURORA_LOOP, { karts: 4 });
    const la = run(a, script);
    const lb = run(b, script);
    expect(la).toEqual(lb);
    expect(JSON.stringify(a.karts)).toBe(JSON.stringify(b.karts));
    expect(la.some((e) => e.type === "boost" && e.source === "drift")).toBe(true);
  });

  it("keeps a kart inside the walls whatever it does", () => {
    const race = createRace(AURORA_LOOP, { karts: 1 });
    const limit = race.track.halfWidth + race.track.shoulder + 1e-9;
    let hits = 0;
    for (let t = 0; t < 60 * 40; t++) {
      race.step([{ throttle: 1, steer: Math.floor(t / 240) % 2 ? 8 : -3, drift: t % 300 > 200 }]);
      hits += race.takeEvents().filter((e) => e.type === "wall").length;
      expect(Math.abs(race.karts[0]!.offset)).toBeLessThanOrEqual(limit);
    }
    expect(hits).toBeGreaterThan(0);
  });

  it("does not count a lap twice when the line is crossed backwards", () => {
    const race = createRace(AURORA_LOOP, { karts: 1 });
    const k = race.karts[0]!;
    // La ligne de départ est en ligne droite : on recule roues droites.
    const drive = (throttle: KartInput["throttle"], until: () => boolean) => {
      for (let t = 0; t < 60 * 60 && !until(); t++) race.step([throttle > 0 ? aiInput(race, 0, AI_PROFILES[2]!) : { throttle, steer: 0, drift: false }]);
    };
    drive(1, () => k.lap === 1 && k.s > 15);
    expect(k.lap).toBe(1);
    drive(-1, () => k.lap === 0);
    expect(k.lap).toBe(0);
    drive(1, () => k.lap === 1 && k.s > 15);
    expect(k.lap).toBe(1);
    expect(race.takeEvents().filter((e) => e.type === "lap")).toEqual([]);
  });

  it("boosts a kart that drives over a boost pad", () => {
    const race = createRace(AURORA_LOOP, { karts: 1 });
    const log = run(race, (r) => [aiInput(r, 0, { ...AI_PROFILES[2]!, lane: 0 })], COUNTDOWN_TICKS + 60 * 5);
    expect(log).toContainEqual({ type: "boost", kart: 0, source: "pad" });
  });

  it("charges a mini-turbo while drifting and releases it on letting go", () => {
    const race = createRace(AURORA_LOOP, { karts: 1 });
    for (let t = 0; t < COUNTDOWN_TICKS + 120; t++) race.step([{ ...aiInput(race, 0, AI_PROFILES[2]!), throttle: 1 }]);
    race.takeEvents();
    race.step([{ throttle: 1, steer: 8, drift: true }]);
    // Contre-braquer élargit le drift sans l'interrompre : le kart reste sur la piste.
    for (let t = 0; t < 50; t++) race.step([{ throttle: 1, steer: -8, drift: true }]);
    expect(race.karts[0]!.drifting).toBe(1);
    race.step([{ ...IDLE, throttle: 1 }]);
    expect(race.takeEvents()).toContainEqual({ type: "boost", kart: 0, source: "drift" });
    expect(race.karts[0]!.boostTicks).toBeGreaterThan(0);
  });
});
