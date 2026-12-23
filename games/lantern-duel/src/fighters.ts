/** Une attaque : durées en images (60 par seconde), distances en mètres devant le combattant. */
export interface Move {
  name: string;
  clip: string;
  startup: number;
  active: number;
  recovery: number;
  damage: number;
  /** Zone touchée devant le combattant, de `reach[0]` à `reach[1]` mètres. */
  reach: [number, number];
  hitstun: number;
  blockstun: number;
  /** Recul de la victime, touchée ou en garde. */
  push: number;
  /** Avancée du combattant pendant la mise en route et la frappe. */
  lunge?: number;
  /** Plusieurs coups répartis sur les images actives. */
  hits?: number;
  knockdown?: boolean;
  /** Encaisse sans être interrompu pendant la mise en route. */
  armor?: boolean;
  /** Intouchable de telle à telle image de l'attaque. */
  invuln?: [number, number];
  projectile?: { speed: number; life: number; kind: "orb" | "bolt" | "star"; size: number };
}

export type MoveId = "light" | "heavy" | "special" | "super";
export type FighterId = "tetsu" | "brann" | "lumi" | "kaede" | "sora";

/** Apparence : corps et coiffures Quaternius (CC0), tenue peinte et gonflée à partir du squelette. */
export interface Look {
  body: "male" | "female";
  /** Hauteur en mètres. */
  height: number;
  hair: string[];
  hairColor: string;
  /** Teinte multipliée à la texture de peau. */
  skin: string;
  top: "gi" | "tee" | "tank" | "none";
  topColor: string;
  pants: "long" | "shorts";
  pantsColor: string;
  belt?: string;
  wraps?: string;
  feet?: string;
}

export interface FighterDef {
  name: string;
  title: string;
  description: string;
  look: Look;
  idle: string;
  color: string;
  health: number;
  walk: number;
  back: number;
  jump: number;
  /** Pour l'écran de sélection, de 1 à 5. */
  stats: { power: number; speed: number; range: number };
  moves: Record<MoveId, Move>;
}

export const FIGHTERS: Record<FighterId, FighterDef> = {
  tetsu: {
    name: "Tetsu",
    title: "Le karatéka du pont",
    description: "Gi blanc et ceinture noire : un combattant équilibré dont la charge d'épaule renverse l'adversaire.",
    look: { body: "male", height: 1.8, hair: ["Hair_Buzzed"], hairColor: "#231d1a", skin: "#ffffff", top: "gi", topColor: "#f2ede4", pants: "long", pantsColor: "#e4dfd4", belt: "#1a1a1a" },
    idle: "Sword_Idle",
    color: "#7fb4ff",
    health: 1000,
    walk: 3.2,
    back: 2.4,
    jump: 8.4,
    stats: { power: 3, speed: 3, range: 3 },
    moves: {
      light: { name: "Direct du poing", clip: "Punch_Jab", startup: 6, active: 3, recovery: 10, damage: 55, reach: [0.3, 1.4], hitstun: 16, blockstun: 10, push: 0.35 },
      heavy: { name: "Gyaku-zuki", clip: "Punch_Cross", startup: 11, active: 4, recovery: 17, damage: 110, reach: [0.3, 1.6], hitstun: 22, blockstun: 15, push: 0.6, lunge: 0.4 },
      special: { name: "Charge d'épaule", clip: "Shield_Dash", startup: 14, active: 8, recovery: 22, damage: 120, reach: [0.2, 1.2], hitstun: 30, blockstun: 18, push: 1.2, lunge: 2.2, knockdown: true },
      super: { name: "Poings de l'aube", clip: "Sword_Heavy_Combo", startup: 8, active: 30, recovery: 26, damage: 300, reach: [0.2, 1.7], hitstun: 40, blockstun: 22, push: 1.4, lunge: 2.6, hits: 4, knockdown: true, invuln: [0, 10] },
    },
  },
  brann: {
    name: "Brann",
    title: "Le lutteur du nord",
    description: "Lent mais terrible : ses crochets frappent fort et sa ruée ne se laisse pas interrompre.",
    look: { body: "male", height: 1.88, hair: ["Hair_Long", "Hair_Beard"], hairColor: "#8a4a24", skin: "#fff2ea", top: "tank", topColor: "#7a2a2a", pants: "long", pantsColor: "#3c4a63", wraps: "#ddd4c0", feet: "#3a2a20" },
    idle: "Idle_Shield_Loop",
    color: "#ff9b5e",
    health: 1150,
    walk: 2.6,
    back: 2,
    jump: 7.6,
    stats: { power: 5, speed: 2, range: 3 },
    moves: {
      light: { name: "Crochet", clip: "Melee_Hook", startup: 8, active: 3, recovery: 12, damage: 65, reach: [0.3, 1.3], hitstun: 16, blockstun: 10, push: 0.4 },
      heavy: { name: "Marteau", clip: "Sword_Regular_C", startup: 18, active: 6, recovery: 22, damage: 170, reach: [0.3, 1.7], hitstun: 26, blockstun: 18, push: 0.8, knockdown: true },
      special: { name: "Ruée", clip: "Sword_Dash", startup: 12, active: 14, recovery: 22, damage: 130, reach: [0, 1.5], hitstun: 24, blockstun: 16, push: 0.8, lunge: 1.4, hits: 2, armor: true },
      super: { name: "Tempête de fer", clip: "Sword_Heavy_Combo", startup: 10, active: 30, recovery: 28, damage: 340, reach: [-0.4, 1.8], hitstun: 40, blockstun: 20, push: 1.2, lunge: 1.6, hits: 5, armor: true, knockdown: true },
    },
  },
  lumi: {
    name: "Lumi",
    title: "L'éveilleuse de lanternes",
    description: "Garde ses distances : ses orbes de lumière traversent l'arène, ses frappes de paume repoussent ceux qui approchent.",
    look: { body: "female", height: 1.7, hair: ["Hair_Long"], hairColor: "#d9d0ee", skin: "#fff4ee", top: "gi", topColor: "#6a4ea6", pants: "long", pantsColor: "#2a2340", belt: "#e6c46a" },
    idle: "Idle_Loop",
    color: "#c69bff",
    health: 900,
    walk: 2.9,
    back: 2.6,
    jump: 8.2,
    stats: { power: 3, speed: 3, range: 5 },
    moves: {
      light: { name: "Paume", clip: "Sword_Regular_A", startup: 7, active: 3, recovery: 11, damage: 50, reach: [0.3, 1.4], hitstun: 15, blockstun: 9, push: 0.45 },
      heavy: { name: "Revers", clip: "Sword_Regular_B", startup: 13, active: 5, recovery: 18, damage: 100, reach: [0.2, 1.6], hitstun: 22, blockstun: 14, push: 0.9 },
      special: { name: "Orbe lunaire", clip: "Spell_Simple_Shoot", startup: 16, active: 1, recovery: 24, damage: 90, reach: [0, 0], hitstun: 20, blockstun: 14, push: 0.5, projectile: { speed: 7, life: 150, kind: "orb", size: 0.35 } },
      super: { name: "Mille lanternes", clip: "Spell_Simple_Shoot", startup: 20, active: 1, recovery: 30, damage: 280, reach: [0, 0], hitstun: 40, blockstun: 24, push: 1.2, knockdown: true, invuln: [0, 20], projectile: { speed: 9, life: 150, kind: "star", size: 0.7 } },
    },
  },
  kaede: {
    name: "Kaede",
    title: "L'ombre des toits",
    description: "Pieds légers et poings rapides : des coups très vifs et une roulade de l'ombre qui traverse les attaques.",
    look: { body: "female", height: 1.66, hair: ["Hair_Buns"], hairColor: "#141212", skin: "#e8c4a2", top: "gi", topColor: "#2e5a48", pants: "long", pantsColor: "#1d2824", belt: "#9e2b2b", wraps: "#2a2a2a", feet: "#202020" },
    idle: "Sword_Idle",
    color: "#7fe0b0",
    health: 900,
    walk: 3.8,
    back: 3,
    jump: 9,
    stats: { power: 2, speed: 5, range: 2 },
    moves: {
      light: { name: "Jab éclair", clip: "Punch_Jab", startup: 4, active: 3, recovery: 8, damage: 45, reach: [0.3, 1.2], hitstun: 15, blockstun: 9, push: 0.3 },
      heavy: { name: "Crochet tournant", clip: "Melee_Hook", startup: 9, active: 4, recovery: 15, damage: 90, reach: [0.3, 1.4], hitstun: 20, blockstun: 13, push: 0.5, lunge: 0.5 },
      special: { name: "Pas de l'ombre", clip: "Roll", startup: 6, active: 10, recovery: 14, damage: 80, reach: [0, 1.1], hitstun: 22, blockstun: 12, push: 0.6, lunge: 3.2, invuln: [0, 14] },
      super: { name: "Nuée de coups", clip: "Sword_Regular_C", startup: 6, active: 20, recovery: 22, damage: 290, reach: [0.2, 1.4], hitstun: 40, blockstun: 20, push: 1, lunge: 1.8, hits: 5, invuln: [0, 8], knockdown: true },
    },
  },
  sora: {
    name: "Sora",
    title: "Le lanceur de shuriken",
    description: "Ses shuriken partent vite et loin ; au corps à corps, il se défend à coups de poing.",
    look: { body: "male", height: 1.76, hair: ["Hair_SimpleParted"], hairColor: "#2a2320", skin: "#9c7460", top: "tee", topColor: "#e0a33a", pants: "long", pantsColor: "#2b3552", wraps: "#efe5cf", feet: "#e8e8e8" },
    idle: "Sword_Idle",
    color: "#ffd166",
    health: 950,
    walk: 3.3,
    back: 2.8,
    jump: 8.6,
    stats: { power: 3, speed: 4, range: 4 },
    moves: {
      light: { name: "Direct", clip: "Punch_Jab", startup: 5, active: 3, recovery: 9, damage: 48, reach: [0.3, 1.2], hitstun: 15, blockstun: 9, push: 0.3 },
      heavy: { name: "Cross", clip: "Punch_Cross", startup: 11, active: 4, recovery: 17, damage: 105, reach: [0.3, 1.5], hitstun: 22, blockstun: 14, push: 0.7 },
      special: { name: "Shuriken", clip: "OverhandThrow", startup: 10, active: 1, recovery: 20, damage: 70, reach: [0, 0], hitstun: 16, blockstun: 10, push: 0.4, projectile: { speed: 14, life: 70, kind: "bolt", size: 0.2 } },
      super: { name: "Pluie de shuriken", clip: "OverhandThrow", startup: 12, active: 24, recovery: 24, damage: 270, reach: [0, 0], hitstun: 30, blockstun: 16, push: 0.5, hits: 4, projectile: { speed: 15, life: 70, kind: "bolt", size: 0.3 } },
    },
  },
};

export const FIGHTER_IDS = Object.keys(FIGHTERS) as FighterId[];
export const MOVE_IDS: MoveId[] = ["light", "heavy", "special", "super"];
