import type { ThemeId } from "../course";

export interface DecorSpec {
  file: string;
  count: number;
  /** Les scans Poly Haven sont à l'échelle réelle : "scale" la module, "size" impose une dimension (m). */
  scale?: [number, number];
  size?: [number, number];
  /** [rayon intérieur depuis le centre de l'île, décalage du bord extérieur par rapport au rivage] (m). */
  ring: [number, number];
  sink?: number;
}

/** Tout ce qui distingue visuellement un parcours d'un autre ; la simulation n'en dépend jamais. */
export interface Theme {
  id: ThemeId;
  hdri: string;
  backgroundIntensity: number;
  environmentIntensity: number;
  /** Flou du ciel en fond (0 = net). */
  backgroundBlurriness: number;
  fog: { color: string; near: number; far: number };
  sun: { color: string; intensity: number; position: [number, number, number] };
  hemisphere: { sky: string; ground: string; intensity: number };
  ground: { texture: string; color: string };
  water: { deep: string; shallow: string; sky: string };
  green: { light: string; dark: string };
  decor: readonly DecorSpec[];
  bench: boolean;
  exposure: number;
  /** Décor généré en code, en plus des modèles. */
  procedural?: "forest";
}

export const THEMES: Record<ThemeId, Theme> = {
  tropical: {
    id: "tropical",
    hdri: "environment/kloofendal_43d_clear_puresky.hdr",
    backgroundIntensity: 0.9,
    environmentIntensity: 0.75,
    backgroundBlurriness: 0,
    fog: { color: "#bfe3f2", near: 40, far: 140 },
    sun: { color: "#fff1d6", intensity: 2.6, position: [14, 22, -10] },
    hemisphere: { sky: "#cdefff", ground: "#e2c79a", intensity: 0.35 },
    ground: { texture: "coast_sand_01", color: "#f3e3c4" },
    water: { deep: "#0b5e86", shallow: "#3fd0c9", sky: "#8fc9e0" },
    green: { light: "#4fa843", dark: "#2a7a36" },
    decor: [
      { file: "props/rock_07.glb", count: 10, size: [0.8, 1.8], ring: [9, 0.4], sink: 0.18 },
      { file: "props/rock_09.glb", count: 8, size: [0.5, 1.2], ring: [6, -1], sink: 0.12 },
      { file: "vegetation/fern_02.glb", count: 14, scale: [0.8, 1.25], ring: [3, -2] },
      { file: "vegetation/flower_gazania.glb", count: 8, scale: [0.9, 1.2], ring: [2, -2.5] },
    ],
    bench: true,
    exposure: 1.05,
  },
  forest: {
    id: "forest",
    hdri: "environment/birchwood.hdr",
    backgroundIntensity: 0.4,
    environmentIntensity: 0.55,
    backgroundBlurriness: 0.25,
    fog: { color: "#27384a", near: 22, far: 90 },
    sun: { color: "#ffd9a8", intensity: 1.5, position: [-16, 18, 8] },
    hemisphere: { sky: "#7f9cc9", ground: "#2e3a24", intensity: 0.3 },
    ground: { texture: "forest_leaves_02", color: "#c9c2b0" },
    water: { deep: "#0b2a33", shallow: "#2f6b62", sky: "#4d6a86" },
    green: { light: "#3f8f5a", dark: "#22603f" },
    decor: [
      { file: "props/rock_moss_set_01.glb", count: 9, size: [0.8, 1.6], ring: [9, 0.4], sink: 0.15 },
      { file: "props/tree_stump_01.glb", count: 6, size: [0.6, 1], ring: [4, -2] },
      { file: "vegetation/shrub_03.glb", count: 12, size: [0.5, 0.9], ring: [3, -2] },
      { file: "vegetation/fern_02.glb", count: 16, scale: [0.8, 1.3], ring: [2, -1.5] },
      { file: "props/dry_branches_medium_01.glb", count: 6, size: [0.6, 1.1], ring: [3, -1.5] },
    ],
    bench: false,
    exposure: 0.8,
    procedural: "forest",
  },
};
