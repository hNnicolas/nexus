import { describe, expect, it } from "vitest";
import type { WalkGrid } from "../sim";
import { createBody, stepBody, WALK_SPEED } from "./controller";
import { findPath, nearestWalkable } from "./pathfind";
import { addItem, buy, buyCharacter, count, newProgress, parseSave, removeItem, sell, useItem, ENERGY_MAX, STACK_MAX } from "./progress";
import { activeObjective, questEvent } from "./quests";

/** Grille de 40 × 40 m, cases de 0,5 m, avec un mur nord-sud en x = 0 percé d'une porte vers z = 15, et une marche de 1 m à l'est. */
function grid(): WalkGrid {
  const cols = 80;
  const rows = 80;
  const walk = new Uint8Array(cols * rows).fill(1);
  const height = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const x = -20 + (c + 0.5) * 0.5;
      const z = -20 + (r + 0.5) * 0.5;
      if (Math.abs(x) < 0.5 && Math.abs(z - 15) > 1.5) walk[r * cols + c] = 0;
      if (x < -15) height[r * cols + c] = 1;
    }
  return { minX: -20, minZ: -20, cell: 0.5, cols, rows, walk, height };
}

const still = { dx: 0, dz: 0, run: false, jump: false, boost: false };
const run = (g: WalkGrid, b: ReturnType<typeof createBody>, m: typeof still, seconds: number) => {
  for (let k = 0; k < seconds * 60; k++) stepBody(g, b, m, 1 / 60);
};

describe("controller", () => {
  it("accelerates to walking speed and stops at walls", () => {
    const g = grid();
    const b = createBody(g, 5, 0);
    run(g, b, { ...still, dx: -1 }, 0.5);
    expect(Math.hypot(b.vx, b.vz)).toBeCloseTo(WALK_SPEED, 1);
    run(g, b, { ...still, dx: -1 }, 3);
    expect(b.x).toBeGreaterThan(0.4);
  });

  it("jumps with gravity and lands back on the ground", () => {
    const g = grid();
    const b = createBody(g, 5, 0);
    const events = stepBody(g, b, { ...still, jump: true }, 1 / 60);
    expect(events).toContain("jump");
    run(g, b, still, 0.2);
    expect(b.y).toBeGreaterThan(0.5);
    run(g, b, still, 1);
    expect(b.grounded).toBe(true);
    expect(b.y).toBe(0);
  });

  it("needs a jump to climb a step taller than half a metre", () => {
    const g = grid();
    const b = createBody(g, -13, 5);
    run(g, b, { ...still, dx: -1 }, 1);
    expect(b.x).toBeGreaterThan(-15);
    stepBody(g, b, { ...still, dx: -1, jump: true }, 1 / 60);
    run(g, b, { ...still, dx: -1 }, 1);
    expect(b.x).toBeLessThan(-15);
    expect(b.y).toBe(1);
  });
});

describe("pathfinding", () => {
  it("goes through the door instead of the wall", () => {
    const g = grid();
    const path = findPath(g, { x: 5, z: 0 }, { x: -5, z: 0 })!;
    expect(path).not.toBeNull();
    expect(path.some((p) => Math.abs(p.z - 15) < 3)).toBe(true);
    expect(path.at(-1)).toEqual({ x: -5, z: 0 });
  });

  it("snaps a point inside a wall to the nearest walkable cell", () => {
    const g = grid();
    const p = nearestWalkable(g, { x: 0, z: 0 })!;
    expect(Math.abs(p.x)).toBeGreaterThanOrEqual(0.5);
  });
});

describe("inventory and economy", () => {
  it("stacks, uses and trades items", () => {
    const p = newProgress();
    expect(addItem(p, "petal", 120)).toBe(STACK_MAX);
    expect(removeItem(p, "petal", 100)).toBe(false);
    expect(sell(p, "petal", 9)).toEqual({ ok: true });
    expect(p.yen).toBe(300 + 45);
    expect(buy(p, "ramune")).toEqual({ ok: true });
    p.energy = 50;
    const used = useItem(p, "ramune");
    expect(used).toEqual({ ok: true, energy: 10, boost: 20 });
    expect(useItem(p, "bell").ok).toBe(false);
    expect(buy(p, "mochi", 10)).toEqual({ ok: false, reason: "Pas assez de yens." });
    p.yen = 700;
    expect(buyCharacter(p, 1)).toEqual({ ok: true });
    expect(p.unlocked).toContain(1);
  });

  it("round-trips a save and rejects corrupt or future data", () => {
    const p = newProgress();
    addItem(p, "flower", 3);
    p.pos = { x: 4, z: -2 };
    const back = parseSave(JSON.stringify(p))!;
    expect(back).toEqual(p);
    expect(parseSave("{oops")).toBeNull();
    expect(parseSave(JSON.stringify({ ...p, v: 99 }))).toBeNull();
    const hacked = parseSave(JSON.stringify({ ...p, energy: 5000, inventory: { petal: -4, nope: 3 }, unlocked: [1, 99] }))!;
    expect(hacked.energy).toBe(ENERGY_MAX);
    expect(hacked.inventory).toEqual({});
    expect(hacked.unlocked).not.toContain(99);
  });
});

describe("quests", () => {
  it("runs the welcome quest and unlocks the next ones", () => {
    const p = newProgress();
    expect(activeObjective(p)?.text).toMatch(/Momo/);
    expect(questEvent(p, { type: "talk", npc: "momo" }).map((n) => n.kind)).toEqual(["step"]);
    addItem(p, "petal", 5);
    expect(questEvent(p, { type: "inventory" }).map((n) => n.kind)).toEqual(["step"]);
    const done = questEvent(p, { type: "talk", npc: "momo" });
    expect(done.map((n) => n.kind)).toEqual(["done", "unlocked", "unlocked", "unlocked"]);
    expect(p.yen).toBe(500);
    expect(count(p, "ramune")).toBe(1);
    expect(p.quests.cat!.status).toBe("available");
  });

  it("needs the cat to follow before Hana thanks you", () => {
    const p = newProgress();
    p.quests.welcome!.status = "done";
    p.quests.cat!.status = "available";
    expect(questEvent(p, { type: "talk", npc: "hana" })[0]!.kind).toBe("started");
    questEvent(p, { type: "found", target: "cat" });
    expect(questEvent(p, { type: "talk", npc: "hana" })[0]!.kind).toBe("missing");
    p.catFollows = true;
    expect(questEvent(p, { type: "talk", npc: "hana" })[0]!.kind).toBe("done");
    expect(count(p, "bell")).toBe(1);
    expect(p.catFollows).toBe(false);
  });

  it("gives the parcel at start and consumes it on delivery", () => {
    const p = newProgress();
    p.quests.welcome!.status = "done";
    p.quests.parcel!.status = "available";
    questEvent(p, { type: "talk", npc: "kaito" });
    expect(count(p, "bento")).toBe(1);
    const n = questEvent(p, { type: "talk", npc: "ren" });
    expect(n[0]!.kind).toBe("done");
    expect(count(p, "bento")).toBe(0);
    expect(p.quests.fox!.status).toBe("available");
    expect(p.quests.matsuri!.status).toBe("available");
  });

  it("completes the fox quest step by step and unlocks a character", () => {
    const p = newProgress();
    p.quests.fox!.status = "active";
    questEvent(p, { type: "found", target: "fox" });
    questEvent(p, { type: "reach", place: "foxDen" });
    addItem(p, "omamori");
    expect(questEvent(p, { type: "inventory" })[0]!.kind).toBe("done");
    expect(p.unlocked).toContain(3);
  });
});
