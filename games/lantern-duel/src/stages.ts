import type { SkyDef } from "./sky";
export type StageId = "dojo" | "shrine" | "temple" | "sakura";

/** Modèle de fond : hauteur en mètres, position (le front du modèle regarde la caméra), `y` pour l'enfoncer dans le sol. */
export interface Backdrop {
  model: string;
  height: number;
  x: number;
  y?: number;
  z: number;
}

/** Accessoire de décor (dossier `props`) : hauteur en mètres, position au sol, rotation autour de la verticale. */
export interface Prop {
  model: "duel_taiko" | "duel_sword_rack" | "duel_screen" | "duel_torii" | "duel_incense" | "duel_bamboo" | "duel_fence" | "duel_parasol" | "wooden_bucket_01";
  height: number;
  x: number;
  z: number;
  rot?: number;
}

export interface StageDef {
  name: string;
  blurb: string;
  sky: string;
  /** Texture Poly Haven de l'estrade et du sol alentour. */
  floor: string;
  ground: string;
  /** Ciel peint des arènes en plein air ; la brume prend la couleur de son horizon. */
  dome?: SkyDef;
  /** Arène fermée par un mur de fond ; sinon le sol file jusqu'au décor. */
  wall: boolean;
  /** Salle de dojo assemblée à partir du kit Machiya (sol, murs, plafond) à la place du sol généré. */
  hall?: boolean;
  light: { sky: string; ground: string; moon: string; warm: string; warmIntensity: number };
  backdrops: Backdrop[];
  /** Arbres en fond : x, z, hauteur. */
  trees: [number, number, number][];
  /** Lanternes de papier suspendues au-dessus de l'arène. */
  hanging: boolean;
  /** Lanternes de pierre supplémentaires en fond : x, z. */
  stones: [number, number][];
  props: Prop[];
  /** Murets de pierre en fond : x, z, longueur. */
  walls?: [number, number, number][];
}

export const STAGES: Record<StageId, StageDef> = {
  dojo: {
    name: "Dojo des lanternes",
    blurb: "Grande salle de tatamis, plafond à caissons et tokonoma.",
    sky: "#1b1534",
    floor: "dark_wooden_planks",
    ground: "flower_scattered_gravel",
    wall: true,
    hall: true,
    light: { sky: "#ffd6a0", ground: "#3a2418", moon: "#ffe0b8", warm: "#ffb46b", warmIntensity: 22 },
    backdrops: [],
    trees: [],
    hanging: false,
    stones: [],
    props: [
      { model: "duel_taiko", height: 1.3, x: -6, z: -3.8, rot: 0.5 },
      { model: "duel_sword_rack", height: 1.1, x: 6.5, z: -4.4 },
      { model: "duel_screen", height: 1.8, x: -9.5, z: -4.2 },
      { model: "duel_screen", height: 1.8, x: 9.5, z: -4.2 },
    ],
  },
  shrine: {
    name: "Sanctuaire du crépuscule",
    blurb: "Parvis dallé devant un sanctuaire de bois et d'or.",
    sky: "#3a2140",
    floor: "cobblestone_large_01",
    ground: "cobblestone_large_01",
    dome: { top: "#24173a", horizon: "#c9785a", ridges: ["#7a4658", "#43283e"], moon: "#ffe8cc", moonAt: [-0.36, 0.14], clouds: "#e3a07a" },
    wall: false,
    light: { sky: "#ffb08a", ground: "#2e2030", moon: "#ffd2a8", warm: "#ff9a5a", warmIntensity: 10 },
    backdrops: [{ model: "duel_shrine", height: 7, x: 0, z: -15 }],
    trees: [[-9, -7, 7], [9.5, -8, 7.5], [-16, -9, 8], [17, -10, 8]],
    hanging: false,
    stones: [[-4.5, -7], [4.5, -7], [-4.5, -11], [4.5, -11]],
    props: [
      { model: "duel_torii", height: 5, x: 0, z: -9 },
      { model: "wooden_bucket_01", height: 0.4, x: -6.5, z: -3.5 },
      { model: "wooden_bucket_01", height: 0.4, x: -6, z: -4.1, rot: 1 },
      { model: "wooden_bucket_01", height: 0.4, x: 7, z: -4 },
    ],
    walls: [[-13, -9, 10], [13, -9, 10]],
  },
  temple: {
    name: "Temple des nuages",
    blurb: "Jardin de gravier au pied d'un temple de montagne.",
    sky: "#16213a",
    floor: "flower_scattered_gravel",
    ground: "flower_scattered_gravel",
    dome: { top: "#0a1124", horizon: "#3c5480", ridges: ["#2c3d62", "#172038"], moon: "#eef2ff", moonAt: [0.36, 0.15], clouds: "#56709e" },
    wall: false,
    light: { sky: "#9fb8ff", ground: "#243040", moon: "#d8e2ff", warm: "#ffc48a", warmIntensity: 8 },
    backdrops: [{ model: "duel_temple", height: 7, x: 1, z: -12 }],
    trees: [[-8, -8, 6], [-15, -10, 7.5], [14, -9, 7], [20, -12, 8]],
    hanging: false,
    stones: [[-3.5, -7], [5.5, -7]],
    props: [
      { model: "duel_incense", height: 0.9, x: 1, z: -6 },
      { model: "duel_bamboo", height: 4.5, x: -11, z: -6 },
      { model: "duel_bamboo", height: 5, x: 12.5, z: -6.5, rot: 2 },
      { model: "duel_fence", height: 1.6, x: -7, z: -9 },
      { model: "duel_fence", height: 1.6, x: 9, z: -9.5 },
    ],
    walls: [[-15, -10, 8], [16, -10.5, 8]],
  },
  sakura: {
    name: "Grand cerisier",
    blurb: "Une cabane-dojo perchée dans un cerisier géant.",
    sky: "#241838",
    floor: "dark_wooden_planks",
    ground: "flower_scattered_gravel",
    dome: { top: "#170e2a", horizon: "#7c4c7e", ridges: ["#4c3264", "#2a1c40"], moon: "#fff0f6", moonAt: [0.38, 0.14], clouds: "#a0709e" },
    wall: false,
    light: { sky: "#ffb3d1", ground: "#2a2030", moon: "#e8d0ff", warm: "#ffb46b", warmIntensity: 12 },
    backdrops: [{ model: "duel_treehouse", height: 10, x: -1, y: -2.5, z: -12 }],
    trees: [[-11, -8, 7], [12, -9, 7.5], [-19, -10, 8]],
    hanging: false,
    stones: [[-6, -6], [5, -6]],
    props: [
      { model: "duel_parasol", height: 2.4, x: -8, z: -4 },
      { model: "duel_parasol", height: 2.2, x: 9, z: -5, rot: 1.2 },
      { model: "duel_screen", height: 1.8, x: -9.5, z: -4.5, rot: 0.3 },
      { model: "duel_bamboo", height: 4, x: 14, z: -6 },
    ],
  },
};

export const STAGE_IDS = Object.keys(STAGES) as StageId[];
