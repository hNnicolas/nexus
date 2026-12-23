import type { ItemId } from "./items";

export type CropId = "turnip" | "carrot" | "pumpkin";
export type PlotStage = "empty" | "sprout" | "growing" | "ripe";

/** Graine à planter, légume récolté, heures de jeu de croissance (arrosé), récolte. */
export const CROPS: Record<CropId, { seed: ItemId; item: ItemId; hours: number; yield: number }> = {
  turnip: { seed: "seedTurnip", item: "turnip", hours: 6, yield: 2 },
  carrot: { seed: "seedCarrot", item: "carrot", hours: 10, yield: 2 },
  pumpkin: { seed: "seedPumpkin", item: "pumpkin", hours: 20, yield: 1 },
};
export const CROP_IDS = Object.keys(CROPS) as CropId[];

/** Un arrosage tient la terre humide pendant ce nombre d'heures de jeu. */
export const WATER_HOURS = 12;
export const PLOT_COUNT = 6;

export interface Plot {
  crop: CropId | null;
  /** Heures de croissance accumulées. */
  growth: number;
  /** Heures d'humidité restantes : la plante ne pousse que dans une terre humide. */
  water: number;
}

export const newPlots = (): Plot[] => Array.from({ length: PLOT_COUNT }, () => ({ crop: null, growth: 0, water: 0 }));

export function plotStage(plot: Plot): PlotStage {
  if (!plot.crop) return "empty";
  const r = plot.growth / CROPS[plot.crop].hours;
  return r >= 1 ? "ripe" : r >= 0.4 ? "growing" : "sprout";
}

export const cropForSeed = (seed: ItemId): CropId | null => CROP_IDS.find((c) => CROPS[c].seed === seed) ?? null;

/** Fait pousser le potager de `hours` heures de jeu. */
export function growPlots(plots: Plot[], hours: number) {
  for (const plot of plots) {
    if (!plot.crop || plot.water <= 0) continue;
    const wet = Math.min(hours, plot.water);
    plot.water -= wet;
    plot.growth = Math.min(CROPS[plot.crop].hours, plot.growth + wet);
  }
}

/** Arrose toutes les parcelles plantées (la pluie, par exemple). */
export function waterAll(plots: Plot[]) {
  for (const plot of plots) if (plot.crop) plot.water = WATER_HOURS;
}

export function plantPlot(plot: Plot, crop: CropId): boolean {
  if (plot.crop) return false;
  Object.assign(plot, { crop, growth: 0, water: 0 });
  return true;
}

export function waterPlot(plot: Plot): boolean {
  if (!plot.crop || plotStage(plot) === "ripe" || plot.water > WATER_HOURS / 2) return false;
  plot.water = WATER_HOURS;
  return true;
}

/** Récolte une parcelle mûre et la libère ; renvoie le légume et la quantité. */
export function harvestPlot(plot: Plot): { item: ItemId; count: number } | null {
  if (!plot.crop || plotStage(plot) !== "ripe") return null;
  const { item, yield: count } = CROPS[plot.crop];
  Object.assign(plot, { crop: null, growth: 0, water: 0 });
  return { item, count };
}
