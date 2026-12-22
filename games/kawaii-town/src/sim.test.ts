import { describe, expect, it } from "vitest";
import { CARRY_MAX, IDLE, SIM_HZ, TREATS, createTown, orderSize, type Input, type Stall, type Town, type TownOptions, type WalkGrid } from "./sim";

/** Place de 40 × 40 m, cases de 0,5 m, avec un mur vertical en x = 5 entre z = −5 et z = 5. */
function plaza(): WalkGrid {
  const cell = 0.5;
  const cols = 80;
  const rows = 80;
  const walk = new Uint8Array(cols * rows).fill(1);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const x = -20 + (c + 0.5) * cell;
      const z = -20 + (r + 0.5) * cell;
      if (Math.abs(x - 5) < 0.5 && Math.abs(z) < 5) walk[r * cols + c] = 0;
    }
  return { minX: -20, minZ: -20, cell, cols, rows, walk, height: new Float32Array(cols * rows) };
}

/** Avance vers (x, z) jusqu'à y être ou jusqu'à `max` ticks. */
function walkTo(town: Town, x: number, z: number, max = 60 * 20) {
  for (let t = 0; t < max && !town.finished; t++) {
    const dx = x - town.player.x;
    const dz = z - town.player.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.3) return true;
    const input: Input = { x: dx / d, z: dz / d, run: true };
    town.step(input);
  }
  return false;
}

const spots = Array.from({ length: 16 }, (_, i) => ({ x: -15 + (i % 4) * 4, z: -15 + Math.floor(i / 4) * 4 }));
const town = (extra: Partial<TownOptions> = {}) =>
  createTown({
    grid: plaza(),
    spawn: { x: 0, z: 0 },
    stalls: [
      { id: "truck", x: 15, z: 15 },
      { id: "yatai", x: -15, z: 15 },
      { id: "kakigori", x: 15, z: -15 },
    ],
    vending: { x: 0, z: 12 },
    spots,
    ...extra,
  });

const firstOrder = (t: Town): Stall => {
  while (!t.stalls[0]!.order) t.step(IDLE);
  return t.stalls[0]!;
};

describe("Kawaii Town", () => {
  it("slides along walls instead of passing through them", () => {
    const t = town();
    for (let k = 0; k < 120; k++) t.step({ x: 1, z: 0.2, run: false });
    expect(t.player.x).toBeLessThan(4.6);
    expect(t.player.z).toBeGreaterThan(0.5);
  });

  it("opens the stalls one after another", () => {
    const t = town();
    t.step(IDLE);
    expect(t.stalls.map((s) => !!s.order)).toEqual([true, false, false]);
    for (let k = 0; k < 13 * SIM_HZ; k++) t.step(IDLE);
    expect(t.stalls.every((s) => s.order)).toBe(true);
  });

  it("only picks up treats an open order still needs, up to the bag limit", () => {
    const t = town({ seed: 3 });
    const stall = firstOrder(t);
    const order = { ...stall.order! };
    for (const item of t.items) walkTo(t, item.x, item.z, 200);
    const open = t.stalls.filter((s) => s.order);
    for (const treat of TREATS) {
      const need = open.reduce((n, s) => n + s.order![treat], 0) + (stall.order ? 0 : order[treat]);
      expect(t.player.carried.filter((c) => c === treat).length).toBeLessThanOrEqual(need);
    }
    expect(t.player.carried.length).toBeLessThanOrEqual(CARRY_MAX);
  });

  it("scores a delivery with combo and tip, then the stall takes a new order later", () => {
    const t = town({ seed: 5 });
    const stall = firstOrder(t);
    const size = orderSize(stall.order!);
    for (const item of t.items) if (stall.order![item.treat] > t.player.carried.filter((c) => c === item.treat).length) walkTo(t, item.x, item.z);
    t.takeEvents();
    walkTo(t, 15, 15);
    const delivered = t.takeEvents().find((e) => e.type === "delivered");
    expect(delivered).toMatchObject({ stall: "truck", multiplier: 1 });
    expect(delivered && delivered.type === "delivered" && delivered.points).toBeGreaterThanOrEqual(size * 100);
    expect(t.combo).toBe(1);
    expect(t.multiplier()).toBe(1.5);
    expect(t.stalls[0]!.order).toBeNull();
    for (let k = 0; k < 5 * SIM_HZ; k++) t.step(IDLE);
    expect(t.stalls[0]!.order).not.toBeNull();
  });

  it("loses the order and resets the combo when patience runs out", () => {
    const t = town();
    firstOrder(t);
    for (let k = 0; k < 70 * SIM_HZ && t.missed === 0; k++) t.step(IDLE);
    expect(t.missed).toBeGreaterThan(0);
    expect(t.combo).toBe(0);
  });

  it("the vending machine gives a timed speed boost with a cooldown", () => {
    const t = town();
    walkTo(t, 0, 9);
    t.takeEvents();
    walkTo(t, 0, 12);
    expect(t.takeEvents().some((e) => e.type === "boost")).toBe(true);
    expect(t.boostTicks).toBeGreaterThan(0);
    for (let k = 0; k < 60; k++) t.step({ x: 0, z: -1, run: false });
    expect(t.player.speed).toBeGreaterThan(8);
    walkTo(t, 0, 12);
    expect(t.takeEvents().some((e) => e.type === "boost")).toBe(false);
  });

  it("ends when the clock runs out", () => {
    const t = town({ seconds: 2 });
    for (let k = 0; k < 200; k++) t.step(IDLE);
    expect(t.finished).toBe(true);
    expect(t.secondsLeft()).toBe(0);
    expect(t.takeEvents().some((e) => e.type === "end")).toBe(true);
  });

  it("is deterministic for a given seed", () => {
    const play = (seed: number) => {
      const t = town({ seed });
      for (const item of t.items) walkTo(t, item.x, item.z, 300);
      return { items: t.items.map((i) => i.treat), stalls: t.stalls.map((s) => s.order), carried: [...t.player.carried], score: t.score };
    };
    expect(play(9)).toEqual(play(9));
  });
});
