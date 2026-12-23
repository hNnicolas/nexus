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

export interface FighterDef {
  name: string;
  title: string;
  description: string;
  /** Modèle KayKit (CC0) et pièces d'équipement visibles. */
  model: string;
  gear: string[];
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
    title: "Le garde du pont",
    description: "Épée et bouclier : un combattant équilibré dont la charge au bouclier renverse l'adversaire.",
    model: "duel_knight",
    gear: ["1H_Sword", "Round_Shield", "Knight_Helmet", "Knight_Cape"],
    idle: "Idle",
    color: "#7fb4ff",
    health: 1000,
    walk: 3.2,
    back: 2.4,
    jump: 8.4,
    stats: { power: 3, speed: 3, range: 3 },
    moves: {
      light: { name: "Taille rapide", clip: "1H_Melee_Attack_Slice_Horizontal", startup: 6, active: 3, recovery: 10, damage: 55, reach: [0.3, 1.5], hitstun: 16, blockstun: 10, push: 0.35 },
      heavy: { name: "Coup d'estoc", clip: "1H_Melee_Attack_Stab", startup: 12, active: 4, recovery: 18, damage: 110, reach: [0.3, 1.9], hitstun: 22, blockstun: 15, push: 0.6, lunge: 0.4 },
      special: { name: "Charge au bouclier", clip: "Block_Attack", startup: 14, active: 8, recovery: 22, damage: 120, reach: [0.2, 1.2], hitstun: 30, blockstun: 18, push: 1.2, lunge: 2.2, knockdown: true },
      super: { name: "Lame de l'aube", clip: "1H_Melee_Attack_Chop", startup: 8, active: 12, recovery: 26, damage: 300, reach: [0.2, 1.9], hitstun: 40, blockstun: 22, push: 1.4, lunge: 2.6, hits: 3, knockdown: true, invuln: [0, 10] },
    },
  },
  brann: {
    name: "Brann",
    title: "La hache du nord",
    description: "Lent mais terrible : sa hache frappe fort et son tourbillon ne se laisse pas interrompre.",
    model: "duel_barbarian",
    gear: ["2H_Axe", "Barbarian_Hat", "Barbarian_Cape"],
    idle: "2H_Melee_Idle",
    color: "#ff9b5e",
    health: 1150,
    walk: 2.6,
    back: 2,
    jump: 7.6,
    stats: { power: 5, speed: 2, range: 3 },
    moves: {
      light: { name: "Coup de pied", clip: "Unarmed_Melee_Attack_Kick", startup: 8, active: 3, recovery: 12, damage: 65, reach: [0.3, 1.4], hitstun: 16, blockstun: 10, push: 0.4 },
      heavy: { name: "Fendoir", clip: "2H_Melee_Attack_Chop", startup: 18, active: 4, recovery: 22, damage: 170, reach: [0.3, 2], hitstun: 26, blockstun: 18, push: 0.8, knockdown: true },
      special: { name: "Tourbillon", clip: "2H_Melee_Attack_Spin", startup: 12, active: 14, recovery: 22, damage: 130, reach: [-0.6, 1.8], hitstun: 24, blockstun: 16, push: 0.8, hits: 2, armor: true },
      super: { name: "Tempête de fer", clip: "2H_Melee_Attack_Spinning", startup: 10, active: 30, recovery: 28, damage: 340, reach: [-0.8, 2], hitstun: 40, blockstun: 20, push: 1.2, lunge: 1.6, hits: 5, armor: true, knockdown: true },
    },
  },
  lumi: {
    name: "Lumi",
    title: "L'éveilleuse de lanternes",
    description: "Garde ses distances : ses orbes de lumière traversent l'arène, son bâton repousse ceux qui approchent.",
    model: "duel_mage",
    gear: ["2H_Staff", "Mage_Hat", "Mage_Cape"],
    idle: "Idle",
    color: "#c69bff",
    health: 900,
    walk: 2.9,
    back: 2.6,
    jump: 8.2,
    stats: { power: 3, speed: 3, range: 5 },
    moves: {
      light: { name: "Pique du bâton", clip: "2H_Melee_Attack_Stab", startup: 7, active: 3, recovery: 11, damage: 50, reach: [0.3, 1.7], hitstun: 15, blockstun: 9, push: 0.45 },
      heavy: { name: "Balayage", clip: "2H_Melee_Attack_Slice", startup: 13, active: 5, recovery: 18, damage: 100, reach: [0.2, 1.9], hitstun: 22, blockstun: 14, push: 0.9 },
      special: { name: "Orbe lunaire", clip: "Spellcast_Shoot", startup: 16, active: 1, recovery: 24, damage: 90, reach: [0, 0], hitstun: 20, blockstun: 14, push: 0.5, projectile: { speed: 7, life: 150, kind: "orb", size: 0.35 } },
      super: { name: "Mille lanternes", clip: "Spellcast_Long", startup: 20, active: 1, recovery: 30, damage: 280, reach: [0, 0], hitstun: 40, blockstun: 24, push: 1.2, knockdown: true, invuln: [0, 20], projectile: { speed: 9, life: 150, kind: "star", size: 0.7 } },
    },
  },
  kaede: {
    name: "Kaede",
    title: "L'ombre des toits",
    description: "Deux dagues et des pieds légers : des coups très rapides et un pas de l'ombre qui traverse les attaques.",
    model: "duel_rogue",
    gear: ["Knife", "Knife_Offhand", "Rogue_Cape"],
    idle: "Idle",
    color: "#7fe0b0",
    health: 900,
    walk: 3.8,
    back: 3,
    jump: 9,
    stats: { power: 2, speed: 5, range: 2 },
    moves: {
      light: { name: "Double entaille", clip: "Dualwield_Melee_Attack_Stab", startup: 4, active: 3, recovery: 8, damage: 45, reach: [0.3, 1.3], hitstun: 15, blockstun: 9, push: 0.3 },
      heavy: { name: "Croisé", clip: "Dualwield_Melee_Attack_Slice", startup: 9, active: 4, recovery: 15, damage: 90, reach: [0.3, 1.5], hitstun: 20, blockstun: 13, push: 0.5, lunge: 0.5 },
      special: { name: "Pas de l'ombre", clip: "Dodge_Forward", startup: 6, active: 10, recovery: 14, damage: 80, reach: [0, 1.1], hitstun: 22, blockstun: 12, push: 0.6, lunge: 3.2, invuln: [0, 14] },
      super: { name: "Nuée de lames", clip: "Dualwield_Melee_Attack_Chop", startup: 6, active: 20, recovery: 22, damage: 290, reach: [0.2, 1.5], hitstun: 40, blockstun: 20, push: 1, lunge: 1.8, hits: 5, invuln: [0, 8], knockdown: true },
    },
  },
  sora: {
    name: "Sora",
    title: "L'arbalétrière encapuchonnée",
    description: "Ses carreaux partent vite et loin ; au corps à corps, elle se défend à coups de poing et de pied.",
    model: "duel_rogue_hooded",
    gear: ["1H_Crossbow", "Rogue_Cape"],
    idle: "Idle",
    color: "#ffd166",
    health: 950,
    walk: 3.3,
    back: 2.8,
    jump: 8.6,
    stats: { power: 3, speed: 4, range: 4 },
    moves: {
      light: { name: "Direct", clip: "Unarmed_Melee_Attack_Punch_A", startup: 5, active: 3, recovery: 9, damage: 48, reach: [0.3, 1.2], hitstun: 15, blockstun: 9, push: 0.3 },
      heavy: { name: "Coup de pied retourné", clip: "Unarmed_Melee_Attack_Kick", startup: 11, active: 4, recovery: 17, damage: 105, reach: [0.3, 1.6], hitstun: 22, blockstun: 14, push: 0.7 },
      special: { name: "Carreau", clip: "1H_Ranged_Shoot", startup: 10, active: 1, recovery: 20, damage: 70, reach: [0, 0], hitstun: 16, blockstun: 10, push: 0.4, projectile: { speed: 14, life: 70, kind: "bolt", size: 0.2 } },
      super: { name: "Pluie de carreaux", clip: "1H_Ranged_Shooting", startup: 12, active: 24, recovery: 24, damage: 270, reach: [0, 0], hitstun: 30, blockstun: 16, push: 0.5, hits: 4, projectile: { speed: 15, life: 70, kind: "bolt", size: 0.3 } },
    },
  },
};

export const FIGHTER_IDS = Object.keys(FIGHTERS) as FighterId[];
export const MOVE_IDS: MoveId[] = ["light", "heavy", "special", "super"];
