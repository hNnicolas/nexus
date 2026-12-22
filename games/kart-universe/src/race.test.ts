import { describe, expect, it } from "vitest";
import { AI_PROFILES, aiInput } from "./ai";
import { COUNTDOWN_TICKS, IDLE, createRace, type KartInput, type Race, type RaceEvent } from "./race";
import { buildTrack, project } from "./track";
import { AURORA_LOOP, TRACKS } from "./tracks";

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

describe("items", () => {
  const withItems = (seed = 7) => createRace(AURORA_LOOP, { karts: 5, items: true, seed });
  const toRacing = (race: Race) => {
    while (race.phase === "countdown") race.step(race.karts.map(() => IDLE));
  };
  const park = (race: Race, i: number, x: number, z: number) => {
    const k = race.karts[i]! as { x: number; z: number; vx: number; vz: number; speed: number; trackIndex: number };
    k.x = x;
    k.z = z;
    k.vx = k.vz = k.speed = 0;
    k.trackIndex = project(race.track, x, z).index;
  };

  it("keeps the time trial free of boxes", () => {
    expect(createRace(AURORA_LOOP, { karts: 1 }).boxes).toHaveLength(0);
    expect(withItems().boxes.length).toBeGreaterThan(0);
  });

  it("gives an item from a box, then makes the box wait before respawning", () => {
    const race = withItems();
    toRacing(race);
    const box = race.boxes[0]!;
    park(race, 0, box.x, box.z);
    race.step(race.karts.map(() => IDLE));
    const k = race.karts[0]!;
    expect(k.item).not.toBeNull();
    expect(race.takeEvents()).toContainEqual({ type: "item", kart: 0, item: k.item, action: "pickup" });
    expect(box.readyTick).toBeGreaterThan(race.tick);
  });

  it("replays identically with the same seed and inputs", () => {
    const play = (seed: number) => {
      const race = withItems(seed);
      const log = run(race, (r) => r.karts.map((_, i) => aiInput(r, i, AI_PROFILES[i]!)), 60 * 200);
      return { log, karts: race.karts.map((k) => [k.x, k.z, k.item, k.spinTicks]) };
    };
    expect(play(3)).toEqual(play(3));
  });

  it("spins out a kart that drives over a mine, unless its shield takes the hit", () => {
    const race = withItems();
    toRacing(race);
    const mines = race.mines as { id: number; x: number; z: number; y: number; owner: number; armTick: number; expireTick: number }[];
    const k = race.karts[1]! as { x: number; z: number; shieldTicks: number; spinTicks: number };
    mines.push({ id: 99, x: k.x, z: k.z, y: 0, owner: 0, armTick: 0, expireTick: 1e9 });
    race.step(race.karts.map(() => IDLE));
    expect(k.spinTicks).toBeGreaterThan(0);
    expect(race.mines).toHaveLength(0);

    k.spinTicks = 0;
    k.shieldTicks = 100;
    mines.push({ id: 100, x: k.x, z: k.z, y: 0, owner: 0, armTick: 0, expireTick: 1e9 });
    race.step(race.karts.map(() => IDLE));
    expect(k.spinTicks).toBe(0);
    expect(k.shieldTicks).toBe(0);
    expect(race.takeEvents()).toContainEqual({ type: "hit", kart: 1, by: 0, item: "mine", blocked: true });
  });

  it("uses an item only once the roulette has stopped, on a fresh press", () => {
    const race = withItems();
    toRacing(race);
    const k = race.karts[0]! as { item: string | null; itemRoll: number; shieldTicks: number };
    k.item = "shield";
    k.itemRoll = 5;
    const press = race.karts.map((_, i) => (i === 0 ? { ...IDLE, item: true } : IDLE));
    race.step(press);
    expect(k.item).toBe("shield");
    for (let t = 0; t < 6; t++) race.step(press);
    expect(k.item).toBe("shield");
    race.step(race.karts.map(() => IDLE));
    race.step(press);
    expect(k.item).toBeNull();
    expect(k.shieldTicks).toBeGreaterThan(0);
  });

  it("lets AI racers pick up and use every kind of item over a full race", () => {
    const race = withItems(11);
    const log = run(race, (r) => r.karts.map((_, i) => aiInput(r, i, AI_PROFILES[i]!)), 60 * 400);
    const picked = log.filter((e) => e.type === "item" && e.action === "pickup");
    const used = new Set(log.flatMap((e) => (e.type === "item" && e.action === "use" ? [e.item] : [])));
    expect(race.phase).toBe("finished");
    expect(picked.length).toBeGreaterThan(10);
    expect([...used].sort()).toEqual(["drone", "mine", "shield", "turbo"]);
    expect(log.some((e) => e.type === "hit")).toBe(true);
  });

  it("sends a drone at the kart just ahead", () => {
    const race = withItems();
    toRacing(race);
    const order = race.standings();
    const chaser = order[3]!;
    const ahead = order[2]!;
    const k = race.karts[chaser]! as { item: string | null; itemRoll: number };
    k.item = "drone";
    k.itemRoll = 0;
    race.step(race.karts.map((_, i) => (i === chaser ? { ...IDLE, item: true } : IDLE)));
    expect(race.drones).toHaveLength(1);
    expect(race.drones[0]!.target).toBe(ahead);
    let hit = false;
    for (let t = 0; t < 600 && !hit; t++) {
      race.step(race.karts.map(() => IDLE));
      hit = race.takeEvents().some((e) => e.type === "hit" && e.kart === ahead && e.item === "drone");
    }
    expect(hit).toBe(true);
  });
});

describe.each(TRACKS)("circuit $name", (def) => {
  it("only brings two stretches together where they truly cross, or on two levels", () => {
    const t = buildTrack(def);
    const wall = t.halfWidth + t.shoulder + 1;
    // Un croisement franc (au moins 40°) ou un pont est permis ; deux tronçons qui se longent, non.
    let worst = Infinity;
    for (let i = 0; i < t.count; i += 2)
      for (let j = i + 2; j < t.count; j += 2) {
        const along = Math.min(t.s[j]! - t.s[i]!, t.length - (t.s[j]! - t.s[i]!));
        if (along < 60) continue;
        const d = Math.hypot(t.x[i]! - t.x[j]!, t.z[i]! - t.z[j]!);
        const cos = Math.abs(t.tx[i]! * t.tx[j]! + t.tz[i]! * t.tz[j]!);
        const crossing = cos < Math.cos((40 * Math.PI) / 180) || Math.abs(t.y[i]! - t.y[j]!) > 4;
        if (!crossing) worst = Math.min(worst, d);
      }
    expect(worst).toBeGreaterThan(2 * wall + 2);
  });

  it("keeps a lap's laps and checkpoints coherent for a kart driving the centre line", () => {
    const race = createRace(def, { karts: 1 });
    run(race, (r) => [aiInput(r, 0, AI_PROFILES[0]!)], 60 * 400);
    const k = race.karts[0]!;
    expect(k.finishTick).not.toBeNull();
    expect(k.lap).toBe(def.laps + 1);
  });

  it("lets every AI racer finish all laps", () => {
    const race = createRace(def, { karts: 5, items: true, seed: 5 });
    run(race, allAi, 60 * 360);
    expect(race.karts.every((k) => k.finishTick !== null)).toBe(true);
  });
});
