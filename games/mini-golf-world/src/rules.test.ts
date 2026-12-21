import { describe, expect, it } from "vitest";
import { FLOOR_THICKNESS, TROPICAL_ISLAND, holeBounds, rampBox, surfaceHeight, wallBox } from "./course";
import { CUP_RADIUS, canSink, formatToPar, scoreLabel, shotSpeed, strokeCap, totals } from "./rules";

describe("rules", () => {
  it("sinks only slow balls inside the cup", () => {
    expect(canSink(0, 0, 1)).toBe(true);
    expect(canSink(0, 0, 5)).toBe(false);
    expect(canSink(CUP_RADIUS + 0.01, 0, 0.5)).toBe(false);
  });

  it("maps power monotonically within bounds", () => {
    expect(shotSpeed(-1)).toBe(shotSpeed(0));
    expect(shotSpeed(2)).toBe(shotSpeed(1));
    expect(shotSpeed(0.5)).toBeGreaterThan(shotSpeed(0.4));
  });

  it("labels scores", () => {
    expect(scoreLabel(1, 3)).toBe("Trou en un !");
    expect(scoreLabel(2, 3)).toBe("Birdie");
    expect(scoreLabel(3, 3)).toBe("Par");
    expect(scoreLabel(8, 3)).toBe("+5");
    expect(strokeCap(3)).toBe(7);
  });

  it("totals only played holes", () => {
    const t = totals([{ par: 2, strokes: 3 }, { par: 3, strokes: 2 }, { par: 3, strokes: null }]);
    expect(t).toEqual({ strokes: 5, par: 5, toPar: 0 });
    expect(formatToPar(0)).toBe("E");
    expect(formatToPar(-2)).toBe("-2");
  });
});

describe("course data", () => {
  for (const hole of TROPICAL_ISLAND.holes) {
    it(`${hole.id}: tee and cup sit on the playable surface`, () => {
      expect(surfaceHeight(hole, hole.tee)).not.toBeNull();
      expect(surfaceHeight(hole, hole.cup)).not.toBeNull();
      expect(Math.hypot(hole.cup[0] - hole.tee[0], hole.cup[1] - hole.tee[1])).toBeGreaterThan(3);
    });
  }

  it("ramp top surface meets both floor heights", () => {
    const hole = TROPICAL_ISLAND.holes[2]!;
    const ramp = hole.pieces.find((p) => p.kind === "ramp");
    if (ramp?.kind !== "ramp") throw new Error("missing ramp");
    const box = rampBox(hole, ramp);
    const [, , , w] = box.rotation;
    const theta = 2 * Math.acos(w);
    const halfLen = box.half[2];
    // Point haut de la face supérieure, côté z max.
    const topY = box.center[1] + Math.cos(theta) * box.half[1] + Math.sin(theta) * halfLen;
    expect(topY).toBeCloseTo(ramp.y1, 5);
    expect(surfaceHeight(hole, [0, 6])).toBeCloseTo(0.25, 5);
    expect(FLOOR_THICKNESS).toBeGreaterThan(0);
  });

  it("walls are oriented along their segment", () => {
    const hole = TROPICAL_ISLAND.holes[0]!;
    const wall = hole.pieces.find((p) => p.kind === "wall");
    if (wall?.kind !== "wall") throw new Error("missing wall");
    const box = wallBox(hole, wall);
    expect(box.half[0] * 2).toBeGreaterThan(Math.hypot(wall.to[0] - wall.from[0], wall.to[1] - wall.from[1]));
  });

  it("holes do not overlap", () => {
    const b = TROPICAL_ISLAND.holes.map(holeBounds);
    for (let i = 0; i < b.length; i++)
      for (let j = i + 1; j < b.length; j++) {
        const a = b[i]!;
        const c = b[j]!;
        const overlap = a.min[0] < c.max[0] && a.max[0] > c.min[0] && a.min[1] < c.max[1] && a.max[1] > c.min[1];
        expect(overlap, `${i}/${j}`).toBe(false);
      }
  });
});
