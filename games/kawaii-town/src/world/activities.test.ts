import { describe, expect, it } from "vitest";
import { fishInZone, pickFish, startFishing, stepFishing, zoneSize, type Fishing, type FishingEvent } from "./fishing";
import { growPlots, harvestPlot, newPlots, plantPlot, plotStage, waterAll, waterPlot } from "./garden";
import { newProgress, parseSave } from "./progress";
import { questEvent } from "./quests";
import { seasonOf, weatherAt } from "./weather";

const seeded = (seed = 7) => {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};

/** Joue une partie de pêche ; `player` décide à chaque pas s'il maintient la touche. */
function play(f: Fishing, player: (f: Fishing) => boolean, rng = seeded()): FishingEvent[] {
  const events: FishingEvent[] = [];
  let wasHeld = false;
  for (let k = 0; k < 60 * 120; k++) {
    const hold = f.phase === "bite" ? true : f.phase === "reel" ? player(f) : false;
    const e = stepFishing(f, { press: hold && !wasHeld, hold }, 1 / 60, rng);
    wasHeld = hold;
    if (!e) continue;
    events.push(e);
    if (e === "caught" || e === "lost" || e === "escaped" || e === "early") break;
  }
  return events;
}

describe("fishing", () => {
  it("lands, bites, hooks and catches when the zone follows the fish", () => {
    const f = startFishing(seeded(), false);
    const events = play(f, (g) => g.zone + g.zoneVel * 0.25 < g.fishPos);
    expect(events).toEqual(["landed", "bite", "hooked", "caught"]);
  });

  it("loses the fish when the line is left alone", () => {
    const f = startFishing(seeded(3), false);
    expect(play(f, () => false).at(-1)).toBe("lost");
  });

  it("lets the fish escape if the bite is missed, and scares it when pulling too early", () => {
    const rng = seeded();
    const f = startFishing(rng, false);
    let e: FishingEvent | null = null;
    for (let k = 0; k < 600 && e !== "escaped"; k++) e = stepFishing(f, { press: false, hold: false }, 1 / 60, rng);
    expect(e).toBe("escaped");
    const g = startFishing(rng, false);
    stepFishing(g, { press: false, hold: false }, 1, rng);
    expect(stepFishing(g, { press: true, hold: true }, 1 / 60, rng)).toBe("early");
  });

  it("widens the zone in assisted mode and favours golden koi at night", () => {
    const f = startFishing(seeded(), false, true);
    expect(zoneSize(f)).toBeGreaterThan(zoneSize(startFishing(seeded(), false)));
    f.fishPos = f.zone + zoneSize(f) / 2 - 0.01;
    expect(fishInZone(f)).toBe(true);
    const rng = seeded(11);
    const count = (night: boolean) => Array.from({ length: 4000 }, () => pickFish(rng, night)).filter((id) => id === "goldKoi").length;
    expect(count(true)).toBeGreaterThan(count(false) * 1.6);
  });
});

describe("garden", () => {
  it("only grows while the soil is wet, then harvests", () => {
    const plots = newPlots();
    const plot = plots[0]!;
    expect(plantPlot(plot, "turnip")).toBe(true);
    expect(plantPlot(plot, "carrot")).toBe(false);
    growPlots(plots, 5);
    expect(plot.growth).toBe(0);
    expect(waterPlot(plot)).toBe(true);
    expect(waterPlot(plot)).toBe(false);
    growPlots(plots, 3);
    expect(plotStage(plot)).toBe("growing");
    expect(harvestPlot(plot)).toBeNull();
    growPlots(plots, 10);
    expect(plotStage(plot)).toBe("ripe");
    expect(harvestPlot(plot)).toEqual({ item: "turnip", count: 2 });
    expect(plotStage(plot)).toBe("empty");
  });

  it("needs a second watering for a pumpkin, which rain can provide", () => {
    const plots = newPlots();
    plantPlot(plots[1]!, "pumpkin");
    waterPlot(plots[1]!);
    growPlots(plots, 30);
    expect(plotStage(plots[1]!)).toBe("growing");
    waterAll(plots);
    growPlots(plots, 30);
    expect(plotStage(plots[1]!)).toBe("ripe");
  });

  it("keeps the garden and fishing log in the save, and unlocks new quests for old saves", () => {
    const p = newProgress();
    plantPlot(p.plots[2]!, "carrot");
    waterPlot(p.plots[2]!);
    p.caught.koi = 2;
    expect(parseSave(JSON.stringify(p))).toEqual(p);
    const old = JSON.parse(JSON.stringify(p));
    delete old.plots;
    delete old.caught;
    old.quests.cat.status = "done";
    delete old.quests.garden;
    const back = parseSave(JSON.stringify({ ...old, plots: [{ crop: "weed", growth: 1 }] }))!;
    expect(back.plots.every((pl) => pl.crop === null)).toBe(true);
    expect(back.quests.garden!.status).toBe("available");
  });

  it("runs Hana's garden quest", () => {
    const p = newProgress();
    p.quests.garden!.status = "available";
    questEvent(p, { type: "talk", npc: "hana" });
    expect(p.inventory.seedTurnip).toBe(4);
    p.inventory.turnip = 3;
    expect(questEvent(p, { type: "talk", npc: "hana" })[0]!.kind).toBe("done");
    expect(p.inventory.seedCarrot).toBe(3);
  });
});

describe("weather", () => {
  it("cycles seasons every five days and keeps a fixed forecast per half-day", () => {
    expect([1, 5, 6, 11, 16, 21].map(seasonOf)).toEqual(["spring", "spring", "summer", "autumn", "winter", "spring"]);
    expect(weatherAt(1, 8)).toBe("clear");
    expect(weatherAt(7, 9)).toBe(weatherAt(7, 11));
    const all = (from: number) => Array.from({ length: 5 }, (_, d) => [weatherAt(from + d, 6), weatherAt(from + d, 18)]).flat();
    const year = Array.from({ length: 40 }, (_, y) => [1, 6, 11, 16].map((d) => all(d + y * 20))).flat();
    expect(year.filter((_, i) => i % 4 === 3).flat()).not.toContain("rain");
    expect(year.filter((_, i) => i % 4 !== 3).flat()).not.toContain("snow");
    expect(new Set(year.flat())).toEqual(new Set(["clear", "cloudy", "rain", "snow"]));
  });
});
