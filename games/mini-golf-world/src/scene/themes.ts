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
};
