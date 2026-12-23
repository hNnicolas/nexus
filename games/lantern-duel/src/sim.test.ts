import { describe, expect, it } from "vitest";
import { cpuInput, createCpu } from "./ai";
import { FIGHTER_IDS, FIGHTERS, type FighterId } from "./fighters";
import { Btn, FPS, METER_MAX, ROUND_SECONDS, createMatch, stepMatch, type Match, type MatchEvent } from "./sim";

const fight = (p1: FighterId = "tetsu", p2: FighterId = "brann") => {
  const m = createMatch(p1, p2);
  run(m, () => [0, 0], 120);
  expect(m.phase).toBe("fight");
  return m;
};

function run(m: Match, inputs: (frame: number) => [number, number], frames: number): MatchEvent[] {
  const events: MatchEvent[] = [];
  for (let k = 0; k < frames; k++) events.push(...stepMatch(m, inputs(k)));
  return events;
}

const tap = (btn: number) => (k: number) => (k === 0 ? btn : 0);

describe("duel", () => {
  it("lands a light attack in range and whiffs out of range", () => {
    const m = fight();
    m.f[1].x = m.f[0].x + 1.2;
    const before = m.f[1].hp;
    const ev = run(m, (k) => [tap(Btn.light)(k), 0], 30);
    expect(ev.some((e) => e.type === "hit" && !e.blocked)).toBe(true);
    expect(m.f[1].hp).toBe(before - FIGHTERS.tetsu.moves.light.damage);

    const far = fight();
    far.f[1].x = far.f[0].x + 3;
    expect(run(far, (k) => [tap(Btn.light)(k), 0], 30).some((e) => e.type === "hit")).toBe(false);
  });

  it("blocks when holding back, taking only chip damage", () => {
    const m = fight();
    m.f[1].x = m.f[0].x + 1.2;
    const before = m.f[1].hp;
    const ev = run(m, (k) => [tap(Btn.heavy)(k), Btn.right], 40);
    const hit = ev.find((e) => e.type === "hit");
    expect(hit).toMatchObject({ blocked: true });
    expect(before - m.f[1].hp).toBeLessThan(FIGHTERS.tetsu.moves.heavy.damage * 0.2);
  });

  it("cancels a light attack into a special when it connects", () => {
    const m = fight("kaede", "brann");
    m.f[1].x = m.f[0].x + 1;
    const ev = run(m, (k) => [k === 0 ? Btn.light : k === 8 ? Btn.special : 0, 0], 60);
    const hits = ev.filter((e) => e.type === "hit");
    expect(hits.length).toBeGreaterThanOrEqual(2);
    expect(hits.at(-1)).toMatchObject({ combo: 2 });
  });

  it("fires projectiles that cross the arena, can be jumped and cancel each other", () => {
    const m = fight("lumi", "brann");
    m.f[1].x = 5;
    const before = m.f[1].hp;
    run(m, (k) => [tap(Btn.special)(k), 0], 120);
    expect(m.f[1].hp).toBeLessThan(before);

    const duel = fight("lumi", "sora");
    duel.f[0].x = -5;
    duel.f[1].x = 5;
    const ev = run(duel, (k) => [k === 0 ? Btn.special : 0, k === 6 ? Btn.special : 0], 120);
    expect(ev.some((e) => e.type === "clash")).toBe(true);
    expect(duel.f[0].hp).toBe(FIGHTERS.lumi.health);
    expect(duel.f[1].hp).toBe(FIGHTERS.sora.health);
  });

  it("spends a full meter on a super", () => {
    const m = fight();
    m.f[0].meter = METER_MAX;
    m.f[1].x = m.f[0].x + 1.2;
    const before = m.f[1].hp;
    run(m, (k) => [k === 0 ? Btn.light | Btn.heavy : 0, 0], 90);
    expect(m.f[0].meter).toBeLessThan(METER_MAX / 2);
    expect(before - m.f[1].hp).toBeGreaterThan(FIGHTERS.tetsu.moves.heavy.damage * 1.5);
  });

  it("knocks out, then plays the next round and ends after two won rounds", () => {
    const m = fight();
    m.f[1].hp = 1;
    m.f[1].x = m.f[0].x + 1.2;
    let ev = run(m, (k) => [tap(Btn.light)(k), 0], 40);
    expect(ev.find((e) => e.type === "ko")).toMatchObject({ loser: 1, timeout: false });
    ev = run(m, () => [0, 0], 300);
    expect(m.round).toBe(2);
    expect(m.f[0].rounds).toBe(1);
    expect(m.f[1].hp).toBe(FIGHTERS.brann.health);
    run(m, () => [0, 0], 100);
    m.f[1].hp = 1;
    m.f[1].x = m.f[0].x + 1.2;
    ev = run(m, (k) => [tap(Btn.light)(k), 0], 300);
    expect(ev.find((e) => e.type === "match")).toMatchObject({ winner: 0 });
    expect(m.phase).toBe("over");
  });

  it("keeps fighters apart even when one is pinned against a wall", () => {
    const m = fight("kaede", "tetsu");
    m.f[0].x = -6.5;
    m.f[1].x = -5;
    run(m, () => [Btn.left, Btn.left], 240);
    expect(m.f[0].x).toBeGreaterThanOrEqual(-7);
    expect(m.f[1].x - m.f[0].x).toBeGreaterThan(0.85);
  });

  it("decides a timeout on remaining health", () => {
    const m = fight();
    m.f[0].hp -= 100;
    const ev = run(m, () => [0, 0], ROUND_SECONDS * FPS + 5);
    expect(ev.find((e) => e.type === "ko")).toMatchObject({ loser: 0, timeout: true });
  });

  it("plays identical CPU matches for the same seeds, and the hard CPU beats an idle dummy", () => {
    const play = (seed: number) => {
      const m = createMatch("sora", "kaede");
      const a = createCpu("normal", seed);
      const b = createCpu("hard", seed + 1);
      for (let k = 0; k < 60 * 60 * 8 && m.phase !== "over"; k++) stepMatch(m, [cpuInput(m, 0, a), cpuInput(m, 1, b)]);
      return { winner: m.winner, frame: m.frame, hp: m.f.map((f) => f.hp) };
    };
    expect(play(7)).toEqual(play(7));
    for (const id of FIGHTER_IDS) {
      const m = createMatch("tetsu", id);
      const cpu = createCpu("hard", 3);
      for (let k = 0; k < 60 * 60 * 8 && m.phase !== "over"; k++) stepMatch(m, [0, cpuInput(m, 1, cpu)]);
      expect(m.winner, id).toBe(1);
    }
  });

  it("déclenche les techniques avec avant + spéciale et bas + spéciale", () => {
    const m = fight("tetsu", "brann");
    m.f[1].x = m.f[0].x + 5;
    const ev = run(m, (k) => [k < 3 ? Btn.right | (k === 0 ? Btn.special : 0) : 0, 0], 60);
    expect(ev.some((e) => e.type === "attack" && e.move === "tech")).toBe(true);
    expect(ev.some((e) => e.type === "projectile" && e.move === "tech")).toBe(true);

    const r = fight("tetsu", "brann");
    r.f[1].x = r.f[0].x + 1;
    let peak = 0;
    const evr = run(r, (k) => {
      peak = Math.max(peak, r.f[0].y);
      return [k < 3 ? Btn.down | (k === 0 ? Btn.special : 0) : 0, 0];
    }, 50);
    expect(evr.some((e) => e.type === "attack" && e.move === "rise")).toBe(true);
    expect(peak).toBeGreaterThan(0.8);
    expect(evr.some((e) => e.type === "hit" && !e.blocked)).toBe(true);
  });

  it("une onde au sol passe sous un adversaire en l'air", () => {
    const m = fight("brann", "tetsu");
    m.f[1].x = m.f[0].x + 4;
    const ev = run(m, (k) => [k < 3 ? Btn.right | (k === 0 ? Btn.special : 0) : 0, k === 34 ? Btn.up : 0], 70);
    expect(ev.some((e) => e.type === "projectile" && e.move === "tech")).toBe(true);
    expect(ev.some((e) => e.type === "hit" && e.who === 0)).toBe(false);
  });

  it("chaque combattant a ses deux techniques", () => {
    for (const id of FIGHTER_IDS) {
      expect(FIGHTERS[id].moves.tech.name).toBeTruthy();
      expect(FIGHTERS[id].moves.rise.name).toBeTruthy();
    }
  });
});
