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
  /** Nœud à extraire quand le fichier est un pack de plusieurs modèles. */
  node?: string;
  /** Marge autour des pistes (m), plus large pour ce qui pourrait masquer la caméra. */
  margin?: number;
  /** Ombre portée ; par défaut, tout sauf la végétation basse. */
  shadow?: boolean;
  /** Aligné le long du rivage (voitures garées) plutôt qu'orienté au hasard. */
  tangent?: boolean;
  /** Couleur unie à la place de la palette du kit (rochers Kenney trop orangés pour le parcours). */
  recolor?: string;
  /** Lueur propre (cristaux) : teinte émissive appliquée à tout le modèle. */
  emissive?: string;
  /** Matériau des ampoules, rendu lumineux. */
  lampMaterial?: string;
}

/** Tout ce qui distingue visuellement un parcours d'un autre ; la simulation n'en dépend jamais. */
export interface Theme {
  id: ThemeId;
  /** Ciel HDRI ; sans HDRI, un dôme dégradé généré en shader (aucun téléchargement). */
  hdri?: string;
  sky?: { top: string; horizon: string; stars: number };
  backgroundIntensity: number;
  environmentIntensity: number;
  /** Flou du ciel en fond (0 = net). */
  backgroundBlurriness: number;
  fog: { color: string; near: number; far: number };
  sun: { color: string; intensity: number; position: [number, number, number] };
  hemisphere: { sky: string; ground: string; intensity: number };
  ground: { texture: string; color: string };
  water: { deep: string; shallow: string; sky: string; foam: number };
  green: { light: string; dark: string };
  /** Teinte appliquée au bois des bordures, et couleur des poteaux et moyeux. */
  borders: { tint: string; trim: string };
  /** Bandes lumineuses au sommet des bordures, une couleur par trou. */
  neon?: readonly string[];
  /** Habillage des poteaux : bambou, souche ou borne lumineuse. */
  posts?: "bamboo" | "stump" | "bollard";
  decor: readonly DecorSpec[];
  bench: boolean;
  exposure: number;
  /** Décor généré en code, en plus des modèles. */
  procedural?: "forest" | "city";
}

export const THEMES: Record<ThemeId, Theme> = {
  tropical: {
    id: "tropical",
    posts: "bamboo",
    hdri: "environment/kloofendal_43d_clear_puresky.hdr",
    backgroundIntensity: 0.9,
    environmentIntensity: 0.75,
    backgroundBlurriness: 0,
    fog: { color: "#bfe3f2", near: 40, far: 140 },
    sun: { color: "#fff1d6", intensity: 2.6, position: [14, 22, -10] },
    hemisphere: { sky: "#cdefff", ground: "#e2c79a", intensity: 0.35 },
    ground: { texture: "coast_sand_01", color: "#f3e3c4" },
    water: { deep: "#0b5e86", shallow: "#3fd0c9", sky: "#8fc9e0", foam: 0.8 },
    green: { light: "#4fa843", dark: "#2a7a36" },
    borders: { tint: "#e8d2b0", trim: "#f4efe6" },
    decor: [
      { file: "props/rock_07.glb", count: 10, size: [0.8, 1.8], ring: [9, 0.4], sink: 0.18 },
      { file: "props/rock_09.glb", count: 8, size: [0.5, 1.2], ring: [6, -1], sink: 0.12 },
      { file: "vegetation/fern_02.glb", count: 14, scale: [0.8, 1.25], ring: [3, -2] },
      { file: "vegetation/flower_gazania.glb", count: 8, scale: [0.9, 1.2], ring: [2, -2.5] },
      { file: "vegetation/coconut_palm.glb", count: 6, size: [5, 7], ring: [10, -0.6], margin: 3, shadow: true },
      { file: "props/lighthouse_low_poly.glb", count: 1, size: [9, 9], ring: [13, -0.4], margin: 4 },
      { file: "vegetation/tropical_plant.glb", count: 12, size: [1.2, 2], ring: [3, -1.5] },
      { file: "props/boat_lowpoly.glb", count: 2, size: [2.6, 3], ring: [12, 0.5], margin: 2, tangent: true },
      { file: "props/low_poly_treasure_chest.glb", count: 2, size: [0.7, 0.9], ring: [6, -1.5], margin: 1.2 },
      // Pirate Kit (Kenney, CC0) : épave échouée, îlots au large, tour de guet, plage animée.
      { file: "props/kenney_pirate_kit.glb", node: "ship-wreck", count: 1, size: [9, 9], ring: [22, 9], margin: 6 },
      { file: "props/kenney_pirate_kit.glb", node: "rocks-sand-a", count: 4, size: [9, 15], ring: [38, 40], margin: 8, shadow: false, recolor: "#a39b8c" },
      { file: "props/kenney_pirate_kit.glb", node: "rocks-sand-b", count: 4, size: [9, 15], ring: [38, 40], margin: 8, shadow: false, recolor: "#978f80" },
      { file: "props/kenney_pirate_kit.glb", node: "rocks-sand-a", count: 3, size: [2.5, 4], ring: [12, 0.2], margin: 2.5, recolor: "#b5ab98" },
      { file: "props/kenney_pirate_kit.glb", node: "tower-watch", count: 1, size: [5, 5], ring: [12, -0.6], margin: 4 },
      { file: "props/kenney_pirate_kit.glb", node: "flag-pirate-high", count: 2, size: [4, 4.5], ring: [11, -0.8], margin: 2 },
      { file: "props/kenney_pirate_kit.glb", node: "palm-detailed-bend", count: 3, size: [5, 6.5], ring: [11, -0.8], margin: 3, shadow: true },
      { file: "props/kenney_pirate_kit.glb", node: "palm-detailed-straight", count: 2, size: [5.5, 7], ring: [11, -0.8], margin: 3, shadow: true },
      { file: "props/kenney_pirate_kit.glb", node: "barrel", count: 5, size: [0.8, 1], ring: [8, -1.2], margin: 1.2 },
      { file: "props/kenney_pirate_kit.glb", node: "crate", count: 4, size: [0.8, 1], ring: [8, -1.2], margin: 1.2 },
      { file: "props/kenney_pirate_kit.glb", node: "chest", count: 1, size: [0.8, 0.9], ring: [8, -1.2], margin: 1.2 },
    ],
    bench: true,
    exposure: 1.05,
  },
  forest: {
    id: "forest",
    posts: "stump",
    hdri: "environment/birchwood.hdr",
    backgroundIntensity: 0.4,
    environmentIntensity: 0.55,
    backgroundBlurriness: 0.25,
    fog: { color: "#27384a", near: 22, far: 90 },
    sun: { color: "#ffd9a8", intensity: 1.5, position: [-16, 18, 8] },
    hemisphere: { sky: "#7f9cc9", ground: "#2e3a24", intensity: 0.3 },
    ground: { texture: "forest_leaves_02", color: "#c9c2b0" },
    water: { deep: "#0b2a33", shallow: "#2f6b62", sky: "#4d6a86", foam: 0.5 },
    green: { light: "#3f8f5a", dark: "#22603f" },
    borders: { tint: "#e8d2b0", trim: "#f4efe6" },
    decor: [
      { file: "props/rock_moss_set_01.glb", count: 9, size: [0.8, 1.6], ring: [9, 0.4], sink: 0.15 },
      { file: "props/tree_stump_01.glb", count: 6, size: [0.6, 1], ring: [4, -2] },
      { file: "vegetation/shrub_03.glb", count: 12, size: [0.5, 0.9], ring: [3, -2] },
      { file: "vegetation/fern_02.glb", count: 16, scale: [0.8, 1.3], ring: [2, -1.5] },
      { file: "props/dry_branches_medium_01.glb", count: 6, size: [0.6, 1.1], ring: [3, -1.5] },
      { file: "props/crystal_rudolfs.glb", count: 8, size: [0.8, 1.6], ring: [4, -1.5], margin: 1.2, emissive: "#3aa8ff" },
      // Nature Kit (Kenney, CC0) : sous-bois, champignons, troncs et souches.
      { file: "props/kenney_nature_kit.glb", node: "mushroom_redGroup", count: 10, size: [0.6, 1], ring: [3, -1.5], margin: 1, shadow: false },
      { file: "props/kenney_nature_kit.glb", node: "mushroom_tanGroup", count: 8, size: [0.6, 1], ring: [3, -1.5], margin: 1, shadow: false },
      { file: "props/kenney_nature_kit.glb", node: "log_stack", count: 4, size: [1.6, 2.2], ring: [6, -1.5], margin: 1.5 },
      { file: "props/kenney_nature_kit.glb", node: "log", count: 5, size: [1.4, 2], ring: [4, -1.5], margin: 1.2 },
      { file: "props/kenney_nature_kit.glb", node: "stump_roundDetailed", count: 5, size: [0.7, 1], ring: [4, -1.5], margin: 1 },
      { file: "props/kenney_nature_kit.glb", node: "plant_bushDetailed", count: 12, size: [0.9, 1.4], ring: [3, -1.2], margin: 1, shadow: false },
      { file: "props/kenney_nature_kit.glb", node: "flower_purpleA", count: 10, size: [0.35, 0.5], ring: [2, -1.5], margin: 0.6, shadow: false },
      { file: "props/kenney_nature_kit.glb", node: "flower_redA", count: 10, size: [0.35, 0.5], ring: [2, -1.5], margin: 0.6, shadow: false },
      { file: "props/kenney_nature_kit.glb", node: "flower_yellowA", count: 10, size: [0.35, 0.5], ring: [2, -1.5], margin: 0.6, shadow: false },
      { file: "props/kenney_nature_kit.glb", node: "rock_tallB", count: 5, size: [1.5, 2.6], ring: [7, -1], margin: 1.5, recolor: "#7f7d74" },
      { file: "props/kenney_nature_kit.glb", node: "stone_largeA", count: 5, size: [1.2, 1.8], ring: [5, -1.2], margin: 1.2, shadow: false, recolor: "#6f6d66" },
      { file: "vegetation/pine_tree_evolveduk.glb", count: 16, size: [5.5, 8], ring: [7.5, -0.8], margin: 3, shadow: true },
    ],
    bench: false,
    exposure: 0.8,
    procedural: "forest",
  },
  neon: {
    id: "neon",
    posts: "bollard",
    sky: { top: "#05030f", horizon: "#3a1850", stars: 0.85 },
    backgroundIntensity: 1,
    environmentIntensity: 0,
    backgroundBlurriness: 0,
    fog: { color: "#1a1030", near: 30, far: 130 },
    sun: { color: "#b9c8ff", intensity: 1.5, position: [10, 24, 14] },
    hemisphere: { sky: "#8a72ff", ground: "#2a3150", intensity: 1.7 },
    ground: { texture: "clean_asphalt", color: "#b8b8cc" },
    water: { deep: "#05060f", shallow: "#1d1840", sky: "#6a3a9a", foam: 0.15 },
    green: { light: "#2a6fd6", dark: "#1d4fa3" },
    borders: { tint: "#3b3f52", trim: "#d9e1ff" },
    neon: ["#ff3ea5", "#36f1ff", "#c6ff3d"],
    decor: [
      { file: "props/low_poly_street_lights.glb", node: "polySurface88", count: 12, size: [3, 3.4], ring: [3, -1], margin: 1.4, lampMaterial: "light" },
      { file: "props/low_poly_street_lights.glb", node: "polySurface69", count: 10, size: [2.6, 3], ring: [3, -1], margin: 1.4, lampMaterial: "light" },
      ...(["car_taxi", "car_sedan", "car_hatchback", "car_stationwagon"] as const).map((node) => ({
        file: "props/kaykit_city_builder_bits.glb",
        node,
        count: 3,
        size: [3.6, 4.2] as [number, number],
        ring: [11, -1.6] as [number, number],
        margin: 2,
        tangent: true,
      })),
      { file: "props/kaykit_city_builder_bits.glb", node: "firehydrant", count: 6, size: [0.7, 0.8], ring: [4, -1], margin: 1 },
      { file: "props/kaykit_city_builder_bits.glb", node: "dumpster", count: 3, size: [1.8, 2], ring: [9, -1.2], margin: 1.6 },
      { file: "props/kaykit_city_builder_bits.glb", node: "trash_A", count: 5, size: [0.8, 0.9], ring: [4, -1], margin: 1 },
      { file: "props/kaykit_city_builder_bits.glb", node: "bench", count: 4, size: [1.6, 1.8], ring: [5, -1], margin: 1.2, tangent: true },
    ],
    bench: false,
    exposure: 1.1,
    procedural: "city",
  },
};
