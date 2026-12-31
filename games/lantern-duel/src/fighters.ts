import type { Prop, PropModel } from "./props";
import type { VoiceId } from "./voices";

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
  /** Élan vertical au départ (m/s) : l'attaque décolle du sol. */
  launch?: number;
  /**
   * `y` : hauteur de vol, 1 m par défaut ; une onde rase le sol. `color` : teinte de l'effet, couleur du combattant par défaut. `model` : objet lancé.
   * `at` : distance de départ devant le combattant (0,7 m par défaut) ; à vitesse nulle, un piège posé. `back` : revient vers le lanceur à mi-course.
   */
  projectile?: { speed: number; life: number; kind: "orb" | "bolt" | "star" | "fire" | "wave"; size: number; y?: number; color?: string; model?: PropModel; at?: number; back?: boolean };
  /** `low` : coup bas, à parer accroupi. `high` : coup plongeant, à parer debout, comme les attaques sautées. */
  level?: "low" | "high";
  /** Saisie au contact, imparable ; se dégage dans les premières images. */
  grab?: boolean;
  /** Parade : un coup au corps à corps reçu pendant les images actives est annulé et puni par ce coup. */
  counter?: boolean;
  /** Usure de la jauge de garde, multipliée. */
  guardCrush?: number;
  /** Traverse l'adversaire pendant la mise en route et la frappe. */
  through?: boolean;
  /** Version renforcée d'une technique, payée sur la jauge de furie. */
  ex?: boolean;
}

/**
 * Coups propres à chaque combattant. `tech` : quart de cercle avant (ou avant) + spéciale, `rise` : avant, bas, bas-avant (ou bas) + spéciale,
 * `rev` : quart de cercle arrière (ou arrière) + spéciale, `command` : avant + coup fort.
 * `low`, `sweep` et `throw` sont communs, dérivés des coups rapide et fort ; les `ex…` renforcent une technique (spéciale + coup fort).
 */
export type OwnMoveId = "light" | "heavy" | "special" | "tech" | "rise" | "rev" | "command" | "super";
export type ExMoveId = "exSpecial" | "exTech" | "exRise" | "exRev";
export type MoveId = OwnMoveId | ExMoveId | "low" | "sweep" | "throw";
export type FighterId = "tetsu" | "brann" | "telimia" | "kaede" | "sora" | "shin" | "runa" | "mika" | "elle" | "akane" | "shura" | "ayame" | "goro" | "rin" | "vesna" | "diane" | "taila" | "kayn";

/** Corps et coiffures Quaternius (CC0), tenue peinte et gonflée à partir du squelette. */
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

/** Personnage complet sur squelette Mixamo (Sketchfab, CC BY 4.0) : les clips UAL y sont transposés au chargement. */
export interface Model {
  model: "duel_kunoichi" | "duel_boxer" | "duel_saboteur" | "duel_monk" | "duel_valeria" | "duel_swipe" | "duel_samurai" | "duel_oni" | "duel_ayame" | "duel_ronin" | "duel_martial" | "duel_huntress" | "duel_knight" | "duel_taila" | "duel_telimia" | "duel_cyber_agent" | "duel_elle" | "duel_kayn";
  height: number;
}

export interface FighterDef {
  name: string;
  title: string;
  description: string;
  /** Réplique de victoire, à l'écran de fin de duel. */
  quote: string;
  look: Look | Model;
  idle: string;
  /** Marche (à reculons pour reculer) et victoire, à défaut celles de tous. */
  walkClip?: string;
  winClip?: string;
  /** Entrée avant la première manche et provocation ; à défaut, mise en garde et appel des mains. */
  introClip?: string;
  tauntClip?: string;
  /** Garde (debout, et accroupie par composition) ; à défaut, la parade d'épée. */
  blockClip?: string;
  /** Illustration : pose signature (clip et instant, en part de sa durée). */
  art: { clip: string; t: number };
  /** Kanji de l'écran de sélection et du face-à-face. */
  emblem: string;
  /** Armes et objets tenus en main. */
  props?: Prop[];
  /** Voix et sa hauteur (vitesse de lecture). */
  voice: { id: VoiceId; pitch: number };
  color: string;
  health: number;
  walk: number;
  back: number;
  jump: number;
  /** Pour l'écran de sélection, de 1 à 5. */
  stats: { power: number; speed: number; range: number };
  moves: Record<MoveId, Move>;
}

type FighterData = Omit<FighterDef, "moves"> & { moves: Record<OwnMoveId, Move> };

const DATA: Record<FighterId, FighterData> = {
  tetsu: {
    name: "Tetsu",
    title: "Le moine du pont",
    description: "Moine errant au chapeau de paille, équilibré : il projette son ki en boule de feu, s'envole d'un uppercut, plonge du talon sur une garde basse et libère une vague d'aube qui balaie les tirs adverses.",
    quote: "Le pont tient bon. Ton esprit, lui, a vacillé.",
    look: { model: "duel_monk", height: 1.8 },
    idle: "Sword_Idle",
    winClip: "Bow",
    introClip: "Bow",
    blockClip: "Block_High",
    walkClip: "Walk_Guard",
    art: { clip: "Shield_Dash", t: 0.45 },
    emblem: "鉄",
    voice: { id: "m3", pitch: 1.0 },
    color: "#7fb4ff",
    health: 1000,
    walk: 3.2,
    back: 2.4,
    jump: 8.4,
    stats: { power: 3, speed: 3, range: 3 },
    moves: {
      light: { name: "Direct du poing", clip: "Jab", startup: 6, active: 3, recovery: 10, damage: 55, reach: [0.3, 1.4], hitstun: 16, blockstun: 10, push: 0.35 },
      heavy: { name: "Gyaku-zuki", clip: "Cross", startup: 11, active: 4, recovery: 17, damage: 110, reach: [0.3, 1.6], hitstun: 22, blockstun: 15, push: 0.6, lunge: 0.4 },
      special: { name: "Talon du pont", clip: "Kick_Axe", startup: 18, active: 4, recovery: 16, damage: 90, reach: [0.3, 1.5], hitstun: 21, blockstun: 11, push: 0.6, lunge: 0.6, level: "high" },
      tech: { name: "Vague de ki", clip: "Palms_Thrust", startup: 13, active: 1, recovery: 22, damage: 95, reach: [0, 0], hitstun: 22, blockstun: 14, push: 0.6, projectile: { speed: 8, life: 120, kind: "fire", size: 0.5, color: "#3a7bff", y: 1.25 } },
      rise: { name: "Poing de l'envol", clip: "Uppercut", startup: 3, active: 14, recovery: 24, damage: 120, reach: [0, 1.1], hitstun: 30, blockstun: 16, push: 0.8, launch: 9, invuln: [0, 8], knockdown: true },
      super: { name: "Vague de l'aube", clip: "Palms_Thrust", startup: 9, active: 18, recovery: 26, damage: 300, reach: [0, 0], hitstun: 40, blockstun: 18, push: 1.2, hits: 4, invuln: [0, 10], knockdown: true, projectile: { speed: 10, life: 120, kind: "fire", size: 0.8, color: "#5b9bff", y: 1.2 } },
      rev: { name: "Tourbillon du pont", clip: "Kick_SpinCrescent", startup: 9, active: 18, recovery: 18, damage: 120, reach: [0, 1.3], hitstun: 22, blockstun: 12, push: 0.7, lunge: 1.8, hits: 3, through: true, knockdown: true },
      command: { name: "Revers plongeant", clip: "Backfist", startup: 19, active: 3, recovery: 15, damage: 70, reach: [0.3, 1.4], hitstun: 19, blockstun: 10, push: 0.5, lunge: 0.3, level: "high" },
    },
  },
  brann: {
    name: "Brann",
    title: "Le boxeur du port",
    description: "Lent mais terrible : ses crochets frappent fort, sa ruée ne se laisse pas interrompre et son étau de docker saisit à travers la garde.",
    quote: "Au port, on appelle ça une petite mise en jambes.",
    look: { model: "duel_boxer", height: 1.86 },
    idle: "Bounce",
    winClip: "Victory_Jump",
    introClip: "Intro_WarmUp",
    tauntClip: "Taunt_Beckon",
    blockClip: "Block_High",
    walkClip: "Walk_Guard",
    art: { clip: "Sword_Dash", t: 0.45 },
    emblem: "拳",
    voice: { id: "m4", pitch: 0.9 },
    color: "#ff9b5e",
    health: 1150,
    walk: 2.6,
    back: 2,
    jump: 7.6,
    stats: { power: 5, speed: 2, range: 3 },
    moves: {
      light: { name: "Crochet", clip: "Hook", startup: 8, active: 3, recovery: 12, damage: 65, reach: [0.3, 1.3], hitstun: 16, blockstun: 10, push: 0.4 },
      heavy: { name: "Marteau", clip: "Sword_Regular_C", startup: 18, active: 6, recovery: 22, damage: 170, reach: [0.3, 1.7], hitstun: 26, blockstun: 18, push: 0.8, knockdown: true },
      special: { name: "Ruée", clip: "Body_Hook", startup: 12, active: 14, recovery: 22, damage: 130, reach: [0, 1.5], hitstun: 24, blockstun: 16, push: 0.8, lunge: 1.4, hits: 2, armor: true },
      tech: { name: "Étau du docker", clip: "Push_Loop", startup: 8, active: 3, recovery: 30, damage: 180, reach: [0, 0.9], hitstun: 30, blockstun: 0, push: 1.2, lunge: 0.8, grab: true, knockdown: true },
      rise: { name: "Crochet de la grue", clip: "Uppercut", startup: 5, active: 10, recovery: 26, damage: 140, reach: [0.1, 1.3], hitstun: 30, blockstun: 18, push: 0.9, launch: 6, armor: true, knockdown: true },
      super: { name: "Tempête de fer", clip: "Punch_Combo", startup: 10, active: 30, recovery: 28, damage: 340, reach: [-0.4, 1.8], hitstun: 40, blockstun: 20, push: 1.2, lunge: 1.6, hits: 5, armor: true, knockdown: true },
      rev: { name: "Esquive-crochet", clip: "Body_Hook", startup: 12, active: 4, recovery: 18, damage: 105, reach: [0.2, 1.4], hitstun: 22, blockstun: 14, push: 0.7, lunge: 0.9, invuln: [0, 9] },
      command: { name: "Swing du docker", clip: "Hook", startup: 16, active: 4, recovery: 20, damage: 120, reach: [0.3, 1.5], hitstun: 24, blockstun: 16, push: 0.8, lunge: 0.6, guardCrush: 2 },
    },
  },
  telimia: {
    name: "Telimia",
    title: "La dame aux roses",
    description: "Gardienne d'un jardin de nuit, lanterne au poing : ses lames de rose tiennent la distance, ses ronces rampent au sol à parer accroupi, ses pétales tombent sur ceux qui sautent, et sa furie les enlace sans échappatoire.",
    quote: "Chaque rose a ses épines. Tu viens de les compter.",
    look: { model: "duel_telimia", height: 1.62 },
    idle: "Idle_Lantern_Loop",
    winClip: "Bow",
    introClip: "Bow",
    art: { clip: "Spell_Simple_Shoot", t: 0.35 },
    emblem: "薔",
    props: [{ model: "duel_chochin", hand: "Left" }],
    voice: { id: "f3", pitch: 1.04 },
    color: "#e8364f",
    health: 900,
    walk: 2.9,
    back: 2.7,
    jump: 8.2,
    stats: { power: 3, speed: 2, range: 5 },
    moves: {
      light: { name: "Estoc de rose", clip: "Sword_Regular_A", startup: 6, active: 3, recovery: 11, damage: 46, reach: [0.3, 1.55], hitstun: 15, blockstun: 9, push: 0.45 },
      heavy: { name: "Taille épineuse", clip: "Sword_Regular_B", startup: 13, active: 5, recovery: 19, damage: 102, reach: [0.2, 1.8], hitstun: 22, blockstun: 14, push: 0.9 },
      special: { name: "Ronce rampante", clip: "Spell_Simple_Shoot", startup: 16, active: 1, recovery: 24, damage: 78, reach: [0, 0], hitstun: 20, blockstun: 13, push: 0.5, level: "low", projectile: { speed: 6, life: 150, kind: "wave", size: 0.5, y: 0.3, color: "#ff3d5a" } },
      tech: { name: "Pluie de pétales", clip: "Palms_Thrust", startup: 18, active: 1, recovery: 24, damage: 92, reach: [0, 0], hitstun: 24, blockstun: 15, push: 0.7, projectile: { speed: 5, life: 180, kind: "star", size: 0.6, y: 1.75, color: "#ff6f91" } },
      rise: { name: "Corolle", clip: "Kick_Roundhouse", startup: 4, active: 12, recovery: 24, damage: 100, reach: [-0.8, 1.2], hitstun: 26, blockstun: 14, push: 1, launch: 5, invuln: [0, 12], knockdown: true },
      super: { name: "Étreinte des ronces", clip: "Push_Loop", startup: 6, active: 2, recovery: 34, damage: 320, reach: [0, 0.9], hitstun: 40, blockstun: 0, push: 1.2, lunge: 2.4, grab: true, invuln: [0, 6], knockdown: true },
      rev: { name: "Haie de ronces", clip: "Spell_Simple_Shoot", startup: 16, active: 1, recovery: 24, damage: 80, reach: [0, 0], hitstun: 24, blockstun: 12, push: 0.4, level: "low", knockdown: true, projectile: { speed: 0, life: 150, kind: "wave", size: 0.6, color: "#ff6b9a", at: 2.4, y: 0.3 } },
      command: { name: "Épine plongeante", clip: "Sword_Regular_B", startup: 20, active: 4, recovery: 16, damage: 75, reach: [0.3, 1.9], hitstun: 20, blockstun: 11, push: 0.5, level: "high" },
    },
  },

  kaede: {
    name: "Kaede",
    title: "L'ombre des toits",
    description: "Pieds légers et poings rapides : sa roulade de l'ombre passe dans le dos de l'adversaire, sa faux du vent rase le sol et sa furie lui renvoie le premier coup.",
    quote: "Tu frappais une ombre. Elle t'a rendu la pareille.",
    look: { model: "duel_kunoichi", height: 1.68 },
    idle: "Sword_Idle",
    winClip: "Taunt",
    introClip: "Intro_Rise",
    tauntClip: "Taunt_Beckon",
    blockClip: "Block_High",
    walkClip: "Walk_Guard",
    art: { clip: "Melee_Hook", t: 0.45 },
    emblem: "楓",
    voice: { id: "f2", pitch: 1.06 },
    color: "#7fe0b0",
    health: 900,
    walk: 3.8,
    back: 3,
    jump: 9,
    stats: { power: 2, speed: 5, range: 2 },
    moves: {
      light: { name: "Jab éclair", clip: "Jab", startup: 4, active: 3, recovery: 8, damage: 45, reach: [0.3, 1.2], hitstun: 15, blockstun: 9, push: 0.3 },
      heavy: { name: "Revers tournant", clip: "Backfist", startup: 9, active: 4, recovery: 15, damage: 90, reach: [0.3, 1.4], hitstun: 20, blockstun: 13, push: 0.5, lunge: 0.5 },
      special: { name: "Pas de l'ombre", clip: "Roll", startup: 6, active: 12, recovery: 14, damage: 70, reach: [-0.6, 0.9], hitstun: 20, blockstun: 11, push: 0.5, lunge: 3.4, invuln: [0, 14], through: true },
      tech: { name: "Faux du vent", clip: "Slide_Start", startup: 7, active: 12, recovery: 18, damage: 90, reach: [0, 1.3], hitstun: 22, blockstun: 12, push: 0.6, lunge: 2.6, level: "low", knockdown: true },
      rise: { name: "Envol de l'hirondelle", clip: "Kick_Side", startup: 2, active: 18, recovery: 22, damage: 120, reach: [-0.3, 1.1], hitstun: 28, blockstun: 14, push: 0.8, launch: 10, hits: 3, invuln: [0, 6], knockdown: true },
      super: { name: "Reflet de l'ombre", clip: "Shield_OneShot", startup: 2, active: 30, recovery: 24, damage: 320, reach: [-0.4, 1.4], hitstun: 40, blockstun: 0, push: 1.2, counter: true, knockdown: true },
      rev: { name: "Croc de l'ombre", clip: "Kick_Roundhouse", startup: 8, active: 4, recovery: 18, damage: 90, reach: [0.2, 1.4], hitstun: 22, blockstun: 12, push: 0.6, lunge: 1.4, invuln: [0, 6], knockdown: true },
      command: { name: "Talon de l'ombre", clip: "Kick_Axe", startup: 15, active: 3, recovery: 14, damage: 60, reach: [0.3, 1.4], hitstun: 19, blockstun: 10, push: 0.4, lunge: 0.4, level: "high" },
    },
  },
  sora: {
    name: "Sora",
    title: "Le lanceur de shuriken",
    description: "Ses shuriken partent vite et loin, rasent le sol ou s'abattent en pluie ; au corps à corps, il se défend à coups de poing.",
    quote: "Trop loin pour me toucher, trop près pour m'esquiver.",
    look: { model: "duel_saboteur", height: 1.78 },
    idle: "Sword_Idle",
    winClip: "Victory_Fist",
    blockClip: "Block_High",
    walkClip: "Walk_Guard",
    art: { clip: "Punch_Cross", t: 0.45 },
    emblem: "影",
    props: [{ model: "duel_shuriken", hand: "Right" }],
    voice: { id: "m1", pitch: 1.05 },
    color: "#ffd166",
    health: 950,
    walk: 3.3,
    back: 2.8,
    jump: 8.6,
    stats: { power: 3, speed: 4, range: 4 },
    moves: {
      light: { name: "Direct", clip: "Jab", startup: 5, active: 3, recovery: 9, damage: 48, reach: [0.3, 1.2], hitstun: 15, blockstun: 9, push: 0.3 },
      heavy: { name: "Chassé avant", clip: "Kick_Front", startup: 11, active: 4, recovery: 17, damage: 105, reach: [0.3, 1.5], hitstun: 22, blockstun: 14, push: 0.7 },
      special: { name: "Shuriken", clip: "OverhandThrow", startup: 10, active: 1, recovery: 20, damage: 70, reach: [0, 0], hitstun: 16, blockstun: 10, push: 0.4, projectile: { speed: 14, life: 70, kind: "bolt", size: 0.2, model: "duel_shuriken" } },
      tech: { name: "Shuriken rasant", clip: "OverhandThrow", startup: 13, active: 1, recovery: 22, damage: 84, reach: [0, 0], hitstun: 20, blockstun: 12, push: 0.5, level: "low", projectile: { speed: 11, life: 90, kind: "fire", size: 0.35, color: "#ff7a2f", model: "duel_shuriken", y: 0.35 } },
      rise: { name: "Ressort du toit", clip: "Roll", startup: 3, active: 14, recovery: 24, damage: 105, reach: [0, 1.1], hitstun: 28, blockstun: 14, push: 0.8, launch: 9, invuln: [0, 6], knockdown: true },
      super: { name: "Pluie de shuriken", clip: "OverhandThrow", startup: 12, active: 24, recovery: 24, damage: 270, reach: [0, 0], hitstun: 30, blockstun: 16, push: 0.5, hits: 4, projectile: { speed: 15, life: 70, kind: "bolt", size: 0.3, model: "duel_shuriken" } },
      rev: { name: "Shuriken retour", clip: "OverhandThrow", startup: 12, active: 1, recovery: 20, damage: 70, reach: [0, 0], hitstun: 18, blockstun: 12, push: 0.4, projectile: { speed: 9, life: 110, kind: "star", size: 0.35, model: "duel_shuriken", back: true } },
      command: { name: "Double ruade", clip: "Kick_Double", startup: 14, active: 8, recovery: 16, damage: 85, reach: [0.3, 1.5], hitstun: 20, blockstun: 12, push: 0.6, hits: 2, lunge: 0.4 },
    },
  },
  shin: {
    name: "Shin",
    title: "L'agent universel",
    description: "Agent cybernétique aux organes remplacés : poing hydraulique qui encaisse sans broncher, tir plasma à courte portée, saisie magnétique qui traverse la garde et protocole blindé qui fonce à travers tout.",
    quote: "Mission accomplie. Rapport transmis.",
    look: { model: "duel_cyber_agent", height: 1.78 },
    idle: "Sword_Idle",
    winClip: "Victory_Fist",
    tauntClip: "Taunt_Beckon",
    blockClip: "Block_High",
    walkClip: "Walk_Guard",
    art: { clip: "Sword_Dash", t: 0.45 },
    emblem: "機",
    voice: { id: "m5", pitch: 1.08 },
    color: "#2ee6c5",
    health: 980,
    walk: 3.4,
    back: 2.8,
    jump: 8.4,
    stats: { power: 4, speed: 4, range: 2 },
    moves: {
      light: { name: "Impulsion", clip: "Jab", startup: 4, active: 3, recovery: 8, damage: 44, reach: [0.3, 1.15], hitstun: 15, blockstun: 9, push: 0.3 },
      heavy: { name: "Poing hydraulique", clip: "Cross", startup: 14, active: 4, recovery: 18, damage: 118, reach: [0.3, 1.4], hitstun: 23, blockstun: 15, push: 0.9, armor: true },
      special: { name: "Tir plasma", clip: "Pistol_Shoot", startup: 9, active: 1, recovery: 18, damage: 60, reach: [0, 0], hitstun: 16, blockstun: 10, push: 0.4, projectile: { speed: 18, life: 55, kind: "bolt", size: 0.22, color: "#2ee6c5" } },
      tech: { name: "Saisie magnétique", clip: "Shield_Dash", startup: 10, active: 3, recovery: 30, damage: 150, reach: [0, 0.9], hitstun: 30, blockstun: 0, push: 1, lunge: 3.2, grab: true, knockdown: true },
      rise: { name: "Réacteur dorsal", clip: "Kick_Front", startup: 3, active: 14, recovery: 26, damage: 125, reach: [0, 1.1], hitstun: 30, blockstun: 16, push: 0.8, launch: 11, invuln: [0, 8], knockdown: true },
      super: { name: "Protocole universel", clip: "Body_Combo", startup: 6, active: 30, recovery: 26, damage: 310, reach: [0.2, 1.5], hitstun: 40, blockstun: 20, push: 1.2, lunge: 3, hits: 6, armor: true, invuln: [0, 6], knockdown: true },
      rev: { name: "Mine magnétique", clip: "Pistol_Shoot", startup: 14, active: 1, recovery: 22, damage: 85, reach: [0, 0], hitstun: 24, blockstun: 12, push: 0.5, knockdown: true, projectile: { speed: 0, life: 180, kind: "orb", size: 0.5, color: "#5ff2ff", at: 1.9, y: 0.6 } },
      command: { name: "Marteau pneumatique", clip: "Sword_Regular_C", startup: 20, active: 4, recovery: 18, damage: 95, reach: [0.3, 1.5], hitstun: 21, blockstun: 12, push: 0.6, level: "high", armor: true },
    },
  },

  runa: {
    name: "Runa",
    title: "La guerrière des steppes",
    description: "Puissante et endurante : sa lance fauche les chevilles de loin, son javelot de foudre file d'un bout à l'autre de l'arène et sa furie en lâche une salve.",
    quote: "Le vent des steppes ne s'arrête pour personne.",
    look: { model: "duel_valeria", height: 1.76 },
    idle: "Idle_Shield_Loop",
    winClip: "Victory_Fist",
    introClip: "Intro_Rise",
    art: { clip: "Shield_Dash", t: 0.45 },
    emblem: "狼",
    voice: { id: "f3", pitch: 0.92 },
    color: "#e05a5a",
    health: 1080,
    walk: 2.9,
    back: 2.3,
    jump: 8,
    stats: { power: 5, speed: 2, range: 4 },
    moves: {
      light: { name: "Coup de botte", clip: "Kick_Push", startup: 7, active: 3, recovery: 11, damage: 58, reach: [0.3, 1.3], hitstun: 16, blockstun: 10, push: 0.4 },
      heavy: { name: "Taille montante", clip: "Sword_Regular_C", startup: 15, active: 5, recovery: 20, damage: 150, reach: [0.3, 1.7], hitstun: 24, blockstun: 16, push: 0.8, knockdown: true },
      special: { name: "Fauche des steppes", clip: "Sword_Regular_C", startup: 14, active: 5, recovery: 22, damage: 105, reach: [0.4, 2.1], hitstun: 22, blockstun: 12, push: 0.8, level: "low", knockdown: true },
      tech: { name: "Javelot de foudre", clip: "OverhandThrow", startup: 15, active: 1, recovery: 22, damage: 100, reach: [0, 0], hitstun: 22, blockstun: 14, push: 0.7, projectile: { speed: 15, life: 70, kind: "bolt", size: 0.35 } },
      rise: { name: "Bond du loup", clip: "Uppercut_Left", startup: 4, active: 12, recovery: 26, damage: 130, reach: [0, 1.2], hitstun: 30, blockstun: 16, push: 0.9, launch: 8, armor: true, knockdown: true },
      super: { name: "Orage de javelots", clip: "OverhandThrow", startup: 10, active: 24, recovery: 26, damage: 320, reach: [0, 0], hitstun: 40, blockstun: 18, push: 1.2, hits: 3, invuln: [0, 10], knockdown: true, projectile: { speed: 16, life: 70, kind: "bolt", size: 0.45 } },
      rev: { name: "Tornade des steppes", clip: "Sword_Heavy_Combo", startup: 14, active: 18, recovery: 22, damage: 150, reach: [0.2, 1.6], hitstun: 24, blockstun: 14, push: 0.8, lunge: 1, hits: 3, armor: true, knockdown: true },
      command: { name: "Talon du yak", clip: "Kick_Axe", startup: 21, active: 4, recovery: 18, damage: 110, reach: [0.3, 1.5], hitstun: 22, blockstun: 14, push: 0.7, level: "high", guardCrush: 1.5 },
    },
  },
  mika: {
    name: "Mika",
    title: "La scie rose",
    description: "Tornade de coups : son disque tranchant fait demi-tour et prend au retour qui l'a esquivé à l'aller, sa ruée scie hache la garde et sa vrille aérienne frappe trois fois.",
    quote: "Ça tourne, ça tranche, et c'est toi qui tombes.",
    look: { model: "duel_swipe", height: 1.6 },
    idle: "Sword_Idle",
    winClip: "Victory_Jump",
    art: { clip: "Sword_Dash", t: 0.45 },
    emblem: "旋",
    voice: { id: "f1", pitch: 1.0 },
    color: "#5ad1e6",
    health: 880,
    walk: 3.9,
    back: 3.1,
    jump: 9.2,
    stats: { power: 2, speed: 5, range: 3 },
    moves: {
      light: { name: "Revers éclair", clip: "Backfist_Left", startup: 4, active: 3, recovery: 8, damage: 44, reach: [0.3, 1.3], hitstun: 15, blockstun: 9, push: 0.3 },
      heavy: { name: "Double taille", clip: "Sword_Regular_B", startup: 10, active: 8, recovery: 16, damage: 96, reach: [0.2, 1.5], hitstun: 21, blockstun: 13, push: 0.6, hits: 2 },
      special: { name: "Ruée scie", clip: "Sword_Dash", startup: 8, active: 12, recovery: 18, damage: 90, reach: [0, 1.3], hitstun: 20, blockstun: 12, push: 0.6, lunge: 2.6, hits: 3, guardCrush: 2 },
      tech: { name: "Disque boomerang", clip: "OverhandThrow", startup: 11, active: 1, recovery: 20, damage: 80, reach: [0, 0], hitstun: 20, blockstun: 12, push: 0.5, projectile: { speed: 10, life: 80, kind: "star", size: 0.4, back: true } },
      rise: { name: "Vrille rose", clip: "Kick_Body", startup: 2, active: 18, recovery: 22, damage: 120, reach: [-0.4, 1.1], hitstun: 28, blockstun: 14, push: 0.8, launch: 10, hits: 3, invuln: [0, 6], knockdown: true },
      super: { name: "Mille éclats", clip: "Sword_Heavy_Combo", startup: 6, active: 30, recovery: 22, damage: 290, reach: [0.2, 1.6], hitstun: 40, blockstun: 20, push: 1, lunge: 2.4, hits: 6, invuln: [0, 8], knockdown: true },
      rev: { name: "Disque rasant", clip: "OverhandThrow", startup: 12, active: 1, recovery: 20, damage: 75, reach: [0, 0], hitstun: 20, blockstun: 12, push: 0.5, level: "low", projectile: { speed: 11, life: 80, kind: "star", size: 0.35, color: "#ff7ac8", y: 0.3 } },
      command: { name: "Scie descendante", clip: "Sword_Regular_C", startup: 18, active: 4, recovery: 15, damage: 70, reach: [0.3, 1.6], hitstun: 19, blockstun: 10, push: 0.5, level: "high" },
    },
  },
  elle: {
    name: "Elle",
    title: "L'éclaireuse tactique",
    description: "Éclaireuse en combinaison de terrain, la plus vive du dojo : glissade de reconnaissance à parer accroupi, grenade solaire qui tient le terrain, saut propulsé contre les sauteurs et frappe orbitale à travers l'arène.",
    quote: "Zone sécurisée. Tu n'étais pas sur la carte.",
    look: { model: "duel_elle", height: 1.66 },
    idle: "Bounce",
    winClip: "Victory_Jump",
    introClip: "Intro_WarmUp",
    blockClip: "Block_High",
    walkClip: "Walk_Guard",
    art: { clip: "OverhandThrow", t: 0.4 },
    emblem: "隼",
    voice: { id: "f2", pitch: 1.0 },
    color: "#ff7ab6",
    health: 880,
    walk: 3.8,
    back: 3.2,
    jump: 9.2,
    stats: { power: 3, speed: 5, range: 3 },
    moves: {
      light: { name: "Jab tactique", clip: "Jab", startup: 4, active: 3, recovery: 8, damage: 43, reach: [0.3, 1.15], hitstun: 15, blockstun: 9, push: 0.3 },
      heavy: { name: "Talon de rangers", clip: "Kick_Push", startup: 10, active: 4, recovery: 15, damage: 96, reach: [0.3, 1.45], hitstun: 21, blockstun: 13, push: 0.6 },
      special: { name: "Glissade de reconnaissance", clip: "Slide_Start", startup: 8, active: 12, recovery: 18, damage: 80, reach: [0, 1.2], hitstun: 24, blockstun: 12, push: 0.7, lunge: 3, level: "low", knockdown: true },
      tech: { name: "Grenade solaire", clip: "OverhandThrow", startup: 14, active: 1, recovery: 22, damage: 96, reach: [0, 0], hitstun: 22, blockstun: 14, push: 0.7, projectile: { speed: 5.5, life: 120, kind: "fire", size: 0.6, color: "#ffb347", y: 0.9 } },
      rise: { name: "Saut propulsé", clip: "NinjaJump_Start", startup: 3, active: 16, recovery: 24, damage: 112, reach: [-0.3, 1.1], hitstun: 28, blockstun: 14, push: 0.8, launch: 10, hits: 2, invuln: [0, 6], knockdown: true },
      super: { name: "Frappe orbitale", clip: "Spell_Simple_Shoot", startup: 20, active: 1, recovery: 28, damage: 290, reach: [0, 0], hitstun: 40, blockstun: 24, push: 1.2, knockdown: true, invuln: [0, 20], projectile: { speed: 20, life: 80, kind: "bolt", size: 0.9, color: "#ff7ab6" } },
      rev: { name: "Mine éclair", clip: "OverhandThrow", startup: 14, active: 1, recovery: 22, damage: 80, reach: [0, 0], hitstun: 24, blockstun: 12, push: 0.5, knockdown: true, projectile: { speed: 0, life: 150, kind: "fire", size: 0.45, color: "#ffd84a", at: 2.1, y: 0.3 } },
      command: { name: "Coude tactique", clip: "Backfist_Left", startup: 9, active: 3, recovery: 16, damage: 70, reach: [0.3, 1.3], hitstun: 18, blockstun: 11, push: 0.5, lunge: 0.8 },
    },
  },

  akane: {
    name: "Akane",
    title: "La lame du iai",
    description: "Maîtresse du iai : son croissant écarlate part d'un revers, sa garde du fourreau tranche quiconque frappe au contact et son coup de l'aube traverse l'adversaire d'un seul trait.",
    quote: "Une seule coupe suffisait. Je t'en ai offert trois.",
    look: { model: "duel_samurai", height: 1.7 },
    idle: "Sword_Idle",
    winClip: "Bow",
    introClip: "Intro_Rise",
    art: { clip: "Sword_Regular_C", t: 0.45 },
    emblem: "茜",
    voice: { id: "f3", pitch: 0.98 },
    color: "#ff8fab",
    health: 980,
    walk: 3.3,
    back: 2.7,
    jump: 8.5,
    stats: { power: 4, speed: 3, range: 4 },
    moves: {
      light: { name: "Taille éclair", clip: "Sword_Regular_A", startup: 6, active: 3, recovery: 10, damage: 52, reach: [0.3, 1.5], hitstun: 15, blockstun: 9, push: 0.35 },
      heavy: { name: "Iai", clip: "Sword_Regular_C", startup: 12, active: 4, recovery: 18, damage: 115, reach: [0.3, 1.8], hitstun: 22, blockstun: 15, push: 0.7, lunge: 0.6 },
      special: { name: "Croissant écarlate", clip: "Sword_Regular_B", startup: 14, active: 1, recovery: 22, damage: 95, reach: [0, 0], hitstun: 22, blockstun: 14, push: 0.6, projectile: { speed: 11, life: 90, kind: "bolt", size: 0.45, color: "#ff4d6d", y: 1.1 } },
      tech: { name: "Garde du fourreau", clip: "Shield_OneShot", startup: 4, active: 18, recovery: 24, damage: 140, reach: [0, 1.6], hitstun: 30, blockstun: 0, push: 1, counter: true, knockdown: true },
      rise: { name: "Lune montante", clip: "Kick_Crescent", startup: 3, active: 14, recovery: 24, damage: 120, reach: [-0.2, 1.3], hitstun: 28, blockstun: 14, push: 0.8, launch: 9, invuln: [0, 7], knockdown: true },
      super: { name: "Coupe de l'aube", clip: "Sword_Dash", startup: 5, active: 8, recovery: 30, damage: 320, reach: [-0.6, 1.6], hitstun: 40, blockstun: 22, push: 1.4, lunge: 4.2, through: true, invuln: [0, 13], knockdown: true },
      rev: { name: "Trois lunes", clip: "Sword_Heavy_Combo", startup: 12, active: 18, recovery: 22, damage: 135, reach: [0.2, 1.7], hitstun: 24, blockstun: 14, push: 0.8, lunge: 0.8, hits: 3, knockdown: true },
      command: { name: "Fourreau plongeant", clip: "Sword_Regular_A", startup: 18, active: 3, recovery: 15, damage: 70, reach: [0.3, 1.6], hitstun: 19, blockstun: 10, push: 0.5, lunge: 0.3, level: "high" },
    },
  },
  shura: {
    name: "Shura",
    title: "L'oni en armure",
    description: "Lente et massive : son poing-massue s'abat sur une garde basse, ses feux follets d'oni avancent sans se presser et sa furie saisit sa proie pour la dévorer.",
    quote: "Mon armure ne connaît pas la fatigue. Toi, si.",
    look: { model: "duel_oni", height: 1.8 },
    idle: "Idle_Shield_Loop",
    walkClip: "Zombie_Walk_Fwd_Loop",
    winClip: "Taunt",
    introClip: "Intro_Rise",
    tauntClip: "Taunt_Beckon",
    art: { clip: "Palms_Thrust", t: 0.45 },
    emblem: "鬼",
    voice: { id: "f3", pitch: 0.86 },
    color: "#b6ff3b",
    health: 1120,
    walk: 2.7,
    back: 2.1,
    jump: 7.8,
    stats: { power: 5, speed: 2, range: 3 },
    moves: {
      light: { name: "Griffe", clip: "Zombie_Scratch", startup: 7, active: 3, recovery: 11, damage: 60, reach: [0.3, 1.3], hitstun: 16, blockstun: 10, push: 0.4 },
      heavy: { name: "Poing-massue", clip: "Sword_Regular_C", startup: 19, active: 5, recovery: 20, damage: 140, reach: [0.3, 1.6], hitstun: 24, blockstun: 13, push: 0.8, level: "high" },
      special: { name: "Charge des cornes", clip: "Shield_Dash", startup: 14, active: 10, recovery: 22, damage: 130, reach: [0.2, 1.3], hitstun: 28, blockstun: 18, push: 1.2, lunge: 2, armor: true, knockdown: true },
      tech: { name: "Onibi", clip: "Palms_Thrust", startup: 16, active: 1, recovery: 22, damage: 100, reach: [0, 0], hitstun: 22, blockstun: 14, push: 0.6, projectile: { speed: 6.5, life: 140, kind: "fire", size: 0.6, color: "#9dff3b", y: 1.25 } },
      rise: { name: "Rugissement", clip: "Kick_SpinBack", startup: 5, active: 12, recovery: 26, damage: 125, reach: [-0.6, 1.2], hitstun: 28, blockstun: 16, push: 1.2, launch: 6, armor: true, knockdown: true },
      super: { name: "Festin de l'oni", clip: "Push_Loop", startup: 5, active: 3, recovery: 36, damage: 380, reach: [0, 1], hitstun: 40, blockstun: 0, push: 1.4, lunge: 1.6, grab: true, invuln: [0, 5], knockdown: true },
      rev: { name: "Onibi rampant", clip: "Spell_Simple_Shoot", startup: 16, active: 1, recovery: 24, damage: 90, reach: [0, 0], hitstun: 24, blockstun: 12, push: 0.5, level: "low", knockdown: true, projectile: { speed: 6, life: 110, kind: "wave", size: 0.6, color: "#ff5a3a", y: 0.3 } },
      command: { name: "Pilon de l'oni", clip: "Shield_OneShot", startup: 22, active: 4, recovery: 20, damage: 120, reach: [0.3, 1.5], hitstun: 24, blockstun: 16, push: 0.8, level: "high", armor: true, guardCrush: 2 },
    },
  },
  ayame: {
    name: "Ayame",
    title: "La danseuse aux kunaï",
    description: "Kunoichi vive et acrobatique : elle sème des kunaï enflammés, tourbillonne au ras du sol, s'envole en vrille et fait pleuvoir une floraison de lames.",
    quote: "Tu regardais mes kunaï. Il fallait regarder mes pieds.",
    look: { model: "duel_ayame", height: 1.64 },
    idle: "Sword_Idle",
    winClip: "Bow",
    introClip: "Intro_Rise",
    art: { clip: "Melee_Hook", t: 0.45 },
    emblem: "菖",
    props: [{ model: "duel_kunai", hand: "Right" }, { model: "duel_kunai", hand: "Left", reverse: true }],
    voice: { id: "f2", pitch: 1.1 },
    color: "#d94dff",
    health: 870,
    walk: 3.8,
    back: 3.2,
    jump: 9.6,
    stats: { power: 3, speed: 5, range: 3 },
    moves: {
      light: { name: "Paume vive", clip: "Jab", startup: 4, active: 3, recovery: 8, damage: 44, reach: [0.3, 1.2], hitstun: 15, blockstun: 9, push: 0.3 },
      heavy: { name: "Coup de talon", clip: "Kick_Crescent", startup: 9, active: 4, recovery: 15, damage: 95, reach: [0.3, 1.45], hitstun: 21, blockstun: 13, push: 0.55, lunge: 0.4 },
      special: { name: "Kunaï de braise", clip: "OverhandThrow", startup: 10, active: 1, recovery: 20, damage: 75, reach: [0, 0], hitstun: 18, blockstun: 11, push: 0.45, projectile: { speed: 12, life: 90, kind: "fire", size: 0.3, color: "#ff5fa0", model: "duel_kunai" } },
      tech: { name: "Tourbillon pourpre", clip: "Slide_Start", startup: 7, active: 12, recovery: 18, damage: 95, reach: [0, 1.3], hitstun: 22, blockstun: 12, push: 0.6, lunge: 2.6, level: "low", hits: 2, knockdown: true },
      rise: { name: "Vol de l'iris", clip: "NinjaJump_Start", startup: 2, active: 18, recovery: 22, damage: 118, reach: [-0.3, 1.1], hitstun: 28, blockstun: 14, push: 0.8, launch: 10, hits: 3, invuln: [0, 6], knockdown: true },
      super: { name: "Floraison de lames", clip: "OverhandThrow", startup: 8, active: 25, recovery: 24, damage: 285, reach: [0, 0], hitstun: 40, blockstun: 16, push: 1, hits: 5, invuln: [0, 10], knockdown: true, projectile: { speed: 13, life: 80, kind: "fire", size: 0.35, color: "#ff5fa0", model: "duel_kunai", y: 1.1 } },
      rev: { name: "Kunaï rasants", clip: "OverhandThrow", startup: 11, active: 8, recovery: 20, damage: 80, reach: [0, 0], hitstun: 18, blockstun: 10, push: 0.4, level: "low", hits: 2, projectile: { speed: 12, life: 70, kind: "bolt", size: 0.25, model: "duel_kunai", y: 0.35 } },
      command: { name: "Talon de l'iris", clip: "Kick_Axe", startup: 16, active: 3, recovery: 14, damage: 65, reach: [0.3, 1.4], hitstun: 19, blockstun: 10, push: 0.4, lunge: 0.3, level: "high" },
    },
  },
  goro: {
    name: "Gorō",
    title: "Le ronin écarlate",
    description: "Colosse aux cornes de démon : ses coups d'épaule encaissent tout, son poing de lave fend la garde et sa colère du volcan entre en éruption tout autour de lui.",
    quote: "Ces cornes ne sont pas là pour faire joli.",
    look: { model: "duel_ronin", height: 1.92 },
    idle: "Idle_Shield_Loop",
    winClip: "Taunt",
    tauntClip: "Taunt_Beckon",
    art: { clip: "Shield_Dash", t: 0.45 },
    emblem: "剛",
    voice: { id: "m2", pitch: 0.88 },
    color: "#ff5a36",
    health: 1080,
    walk: 2.7,
    back: 2.2,
    jump: 7.8,
    stats: { power: 5, speed: 2, range: 3 },
    moves: {
      light: { name: "Revers de poing", clip: "Backfist", startup: 7, active: 3, recovery: 11, damage: 62, reach: [0.3, 1.35], hitstun: 16, blockstun: 10, push: 0.4 },
      heavy: { name: "Ruade du démon", clip: "Kick_Back", startup: 15, active: 5, recovery: 20, damage: 160, reach: [0.3, 1.6], hitstun: 25, blockstun: 17, push: 0.9, knockdown: true },
      special: { name: "Charge du taureau", clip: "Shield_Dash", startup: 13, active: 10, recovery: 22, damage: 130, reach: [0.2, 1.3], hitstun: 28, blockstun: 18, push: 1.2, lunge: 2.2, armor: true, knockdown: true },
      tech: { name: "Poing de lave", clip: "Palms_Thrust", startup: 16, active: 1, recovery: 22, damage: 105, reach: [0, 0], hitstun: 22, blockstun: 16, push: 0.8, armor: true, guardCrush: 3, projectile: { speed: 6.5, life: 120, kind: "fire", size: 0.6, color: "#ff5a36", y: 1.2 } },
      rise: { name: "Corne montante", clip: "Uppercut", startup: 5, active: 10, recovery: 26, damage: 145, reach: [0.1, 1.3], hitstun: 30, blockstun: 18, push: 0.9, launch: 6, armor: true, knockdown: true },
      super: { name: "Colère du volcan", clip: "Shield_OneShot", startup: 8, active: 30, recovery: 30, damage: 350, reach: [-1.4, 1.6], hitstun: 40, blockstun: 20, push: 1.4, hits: 5, armor: true, guardCrush: 2, knockdown: true },
      rev: { name: "Ruée de lave", clip: "Body_Combo", startup: 14, active: 18, recovery: 22, damage: 150, reach: [0.2, 1.4], hitstun: 24, blockstun: 14, push: 0.8, lunge: 1, hits: 3, armor: true, knockdown: true },
      command: { name: "Marteau du démon", clip: "Sword_Regular_C", startup: 22, active: 4, recovery: 20, damage: 120, reach: [0.3, 1.5], hitstun: 24, blockstun: 16, push: 0.8, level: "high", armor: true },
    },
  },
  rin: {
    name: "Rin",
    title: "La griffe du singe",
    description: "Acrobate du kung-fu : ses coups de pied fouettent de loin, son bond de la branche retombe sur une garde basse et sa danse du roi singe la relance en plein saut.",
    quote: "Trop lent pour attraper un singe !",
    look: { model: "duel_martial", height: 1.66 },
    idle: "Sword_Idle",
    winClip: "Victory_Fist",
    tauntClip: "Taunt_Beckon",
    blockClip: "Block_High",
    walkClip: "Walk_Guard",
    art: { clip: "Melee_Hook", t: 0.45 },
    emblem: "猿",
    voice: { id: "f1", pitch: 1.08 },
    color: "#ffb02e",
    health: 890,
    walk: 3.7,
    back: 3.1,
    jump: 9.8,
    stats: { power: 3, speed: 4, range: 4 },
    moves: {
      light: { name: "Paume du singe", clip: "Jab", startup: 5, active: 3, recovery: 9, damage: 46, reach: [0.3, 1.3], hitstun: 15, blockstun: 9, push: 0.3 },
      heavy: { name: "Fouet du pied", clip: "Kick_Roundhouse", startup: 10, active: 5, recovery: 16, damage: 100, reach: [0.3, 1.65], hitstun: 22, blockstun: 14, push: 0.6 },
      special: { name: "Bond de la branche", clip: "NinjaJump_Start", startup: 8, active: 10, recovery: 16, damage: 88, reach: [0, 1.2], hitstun: 21, blockstun: 11, push: 0.6, lunge: 2.6, launch: 6, level: "high" },
      tech: { name: "Griffe de vent", clip: "Spell_Simple_Shoot", startup: 13, active: 1, recovery: 22, damage: 88, reach: [0, 0], hitstun: 20, blockstun: 13, push: 0.5, projectile: { speed: 9, life: 120, kind: "orb", size: 0.4, color: "#ffb02e" } },
      rise: { name: "Saut du roi singe", clip: "NinjaJump_Start", startup: 2, active: 18, recovery: 22, damage: 122, reach: [-0.3, 1.15], hitstun: 28, blockstun: 14, push: 0.8, launch: 10, hits: 3, invuln: [0, 6], knockdown: true },
      super: { name: "Danse du roi singe", clip: "Kick_Double", startup: 5, active: 30, recovery: 24, damage: 295, reach: [-0.4, 1.4], hitstun: 40, blockstun: 20, push: 1.1, lunge: 2.4, launch: 9, hits: 6, invuln: [0, 10], knockdown: true },
      rev: { name: "Roulade du singe", clip: "Roll", startup: 10, active: 10, recovery: 20, damage: 75, reach: [0, 1.2], hitstun: 0, blockstun: 12, push: 0.5, lunge: 2.2, through: true, level: "low", knockdown: true },
      command: { name: "Croissant du singe", clip: "Kick_SpinCrescent", startup: 17, active: 4, recovery: 15, damage: 70, reach: [0.3, 1.5], hitstun: 19, blockstun: 10, push: 0.5, level: "high" },
    },
  },
  vesna: {
    name: "Vesna",
    title: "La chasseresse ailée",
    description: "Traqueuse au manteau de plumes : son tir du faucon file au-dessus des têtes baissées, son collet attend au sol qui s'avance et sa furie fait tomber une tempête de plumes.",
    quote: "La proie ne voit jamais le ciel tomber.",
    look: { model: "duel_huntress", height: 1.72 },
    idle: "Sword_Idle",
    winClip: "Victory_Fist",
    art: { clip: "Spell_Simple_Shoot", t: 0.35 },
    emblem: "翼",
    voice: { id: "f2", pitch: 0.94 },
    color: "#ff6f91",
    health: 900,
    walk: 3.4,
    back: 3.2,
    jump: 9.4,
    stats: { power: 3, speed: 3, range: 5 },
    moves: {
      light: { name: "Couteau de chasse", clip: "Sword_Regular_A", startup: 5, active: 3, recovery: 9, damage: 46, reach: [0.3, 1.25], hitstun: 15, blockstun: 9, push: 0.3 },
      heavy: { name: "Serre du rapace", clip: "Kick_Side", startup: 11, active: 5, recovery: 17, damage: 104, reach: [0.3, 1.5], hitstun: 22, blockstun: 14, push: 0.7 },
      special: { name: "Tir du faucon", clip: "Spell_Simple_Shoot", startup: 12, active: 1, recovery: 20, damage: 84, reach: [0, 0], hitstun: 20, blockstun: 12, push: 0.5, projectile: { speed: 14, life: 90, kind: "bolt", size: 0.35, y: 1.35 } },
      tech: { name: "Collet de chasse", clip: "OverhandThrow", startup: 14, active: 1, recovery: 20, damage: 90, reach: [0, 0], hitstun: 24, blockstun: 14, push: 0.6, level: "low", knockdown: true, projectile: { speed: 0, life: 240, kind: "wave", size: 0.5, y: 0.3, at: 2.6 } },
      rise: { name: "Piqué du rapace", clip: "NinjaJump_Start", startup: 3, active: 16, recovery: 22, damage: 118, reach: [-0.3, 1.15], hitstun: 28, blockstun: 14, push: 0.8, launch: 9, hits: 2, invuln: [0, 6], knockdown: true },
      super: { name: "Tempête de plumes", clip: "OverhandThrow", startup: 9, active: 25, recovery: 24, damage: 290, reach: [0, 0], hitstun: 40, blockstun: 16, push: 1, hits: 5, invuln: [0, 10], knockdown: true, projectile: { speed: 12, life: 90, kind: "star", size: 0.4 } },
      rev: { name: "Piège à mâchoires", clip: "OverhandThrow", startup: 14, active: 1, recovery: 22, damage: 85, reach: [0, 0], hitstun: 26, blockstun: 12, push: 0.4, level: "low", knockdown: true, projectile: { speed: 0, life: 180, kind: "star", size: 0.4, color: "#c9b27a", at: 2.3, y: 0.2 } },
      command: { name: "Serre plongeante", clip: "Kick_Axe", startup: 18, active: 3, recovery: 15, damage: 75, reach: [0.3, 1.5], hitstun: 20, blockstun: 11, push: 0.5, level: "high" },
    },
  },
  taila: {
    name: "Taila",
    title: "La messagère de l'orage",
    description: "Coursière des toits en veste de pluie : elle file à travers son adversaire en court-circuit pour frapper dans son dos, lâche des éclairs par paires et finit en orage qui traverse tout.",
    quote: "Livraison express. Signe ici… ah, trop tard.",
    look: { model: "duel_taila", height: 1.62 },
    idle: "Bounce",
    winClip: "Victory_Jump",
    introClip: "Intro_WarmUp",
    tauntClip: "Taunt_Beckon",
    blockClip: "Block_High",
    walkClip: "Walk_Guard",
    art: { clip: "Punch_Cross", t: 0.4 },
    emblem: "嵐",
    voice: { id: "f1", pitch: 0.94 },
    color: "#4f8dff",
    health: 880,
    walk: 3.8,
    back: 3.2,
    jump: 9.6,
    stats: { power: 3, speed: 5, range: 3 },
    moves: {
      light: { name: "Revers de manche", clip: "Backfist", startup: 4, active: 3, recovery: 9, damage: 44, reach: [0.3, 1.2], hitstun: 15, blockstun: 9, push: 0.3 },
      heavy: { name: "Talon tournant", clip: "Kick_SpinBack", startup: 9, active: 4, recovery: 16, damage: 98, reach: [0.3, 1.45], hitstun: 22, blockstun: 14, push: 0.6 },
      special: { name: "Court-circuit", clip: "Sword_Dash", startup: 6, active: 12, recovery: 18, damage: 72, reach: [-0.6, 0.9], hitstun: 22, blockstun: 12, push: 0.5, lunge: 3.6, through: true, invuln: [0, 6] },
      tech: { name: "Éclairs jumeaux", clip: "Spell_Simple_Shoot", startup: 11, active: 12, recovery: 20, damage: 96, reach: [0, 0], hitstun: 18, blockstun: 12, push: 0.4, hits: 2, projectile: { speed: 14, life: 80, kind: "bolt", size: 0.35, color: "#7fb8ff", y: 1.2 } },
      rise: { name: "Paratonnerre", clip: "NinjaJump_Start", startup: 3, active: 16, recovery: 22, damage: 116, reach: [-0.3, 1.1], hitstun: 28, blockstun: 14, push: 0.8, launch: 9.5, hits: 2, invuln: [0, 6], knockdown: true },
      super: { name: "Orage d'été", clip: "Sword_Dash", startup: 7, active: 30, recovery: 24, damage: 290, reach: [-0.8, 1.2], hitstun: 40, blockstun: 20, push: 1.1, lunge: 4.5, hits: 5, through: true, invuln: [0, 10], knockdown: true },
      rev: { name: "Boule d'orage", clip: "Palms_Thrust", startup: 15, active: 1, recovery: 24, damage: 90, reach: [0, 0], hitstun: 22, blockstun: 14, push: 0.5, hits: 2, projectile: { speed: 5, life: 160, kind: "orb", size: 0.55, color: "#9fd8ff", y: 1.1 } },
      command: { name: "Foudre descendante", clip: "Kick_Crescent", startup: 17, active: 3, recovery: 15, damage: 70, reach: [0.3, 1.5], hitstun: 19, blockstun: 10, push: 0.5, level: "high" },
    },
  },
  kayn: {
    name: "Kayn",
    title: "La voix interdite",
    description: "Chanteur aux pouvoirs imprévisibles : ses notes frappent à distance, sa révérence plonge sur une garde accroupie, son contre-ut renvoie les coups au corps à corps et son aria finale traverse les projectiles adverses.",
    quote: "Le rappel ? Désolé, la salle n'existe plus.",
    look: { model: "duel_kayn", height: 1.8 },
    idle: "Sword_Idle",
    winClip: "Taunt",
    tauntClip: "Taunt_Beckon",
    blockClip: "Block_High",
    walkClip: "Walk_Guard",
    art: { clip: "Spell_Simple_Shoot", t: 0.4 },
    emblem: "歌",
    voice: { id: "f3", pitch: 1.1 },
    color: "#f2c94c",
    health: 940,
    walk: 3.2,
    back: 2.8,
    jump: 8.8,
    stats: { power: 4, speed: 3, range: 4 },
    moves: {
      light: { name: "Battement de mesure", clip: "Jab", startup: 5, active: 3, recovery: 9, damage: 47, reach: [0.3, 1.25], hitstun: 15, blockstun: 9, push: 0.3 },
      heavy: { name: "Révérence tranchante", clip: "Sword_Regular_C", startup: 19, active: 4, recovery: 16, damage: 96, reach: [0.2, 1.55], hitstun: 22, blockstun: 12, push: 0.7, level: "high" },
      special: { name: "Note perçante", clip: "Spell_Simple_Shoot", startup: 13, active: 1, recovery: 22, damage: 85, reach: [0, 0], hitstun: 20, blockstun: 13, push: 0.5, projectile: { speed: 10, life: 110, kind: "orb", size: 0.38, color: "#ffe08a" } },
      tech: { name: "Contre-ut", clip: "Shield_OneShot", startup: 3, active: 20, recovery: 22, damage: 130, reach: [0, 1.3], hitstun: 30, blockstun: 0, push: 1, counter: true, knockdown: true },
      rise: { name: "Crescendo", clip: "Kick_SpinCrescent", startup: 5, active: 12, recovery: 26, damage: 112, reach: [-0.5, 1.2], hitstun: 28, blockstun: 14, push: 0.6, hits: 3, invuln: [0, 9], knockdown: true },
      super: { name: "Aria finale", clip: "Spell_Simple_Shoot", startup: 10, active: 24, recovery: 26, damage: 300, reach: [0, 0], hitstun: 40, blockstun: 18, push: 1.2, hits: 3, invuln: [0, 10], knockdown: true, projectile: { speed: 7, life: 140, kind: "wave", size: 1, y: 1, color: "#ffe08a" } },
      rev: { name: "Écho grave", clip: "Spell_Simple_Shoot", startup: 14, active: 1, recovery: 22, damage: 80, reach: [0, 0], hitstun: 20, blockstun: 12, push: 0.5, level: "low", projectile: { speed: 7, life: 100, kind: "wave", size: 0.55, color: "#b48cff", y: 0.3 } },
      command: { name: "Point d'orgue", clip: "Sword_Regular_B", startup: 19, active: 4, recovery: 15, damage: 75, reach: [0.3, 1.7], hitstun: 20, blockstun: 11, push: 0.5, level: "high" },
    },
  },
  diane: {
    name: "Diane",
    title: "La chevalière du serment",
    description: "Lame longue et garde de fer : son estoc perce les assauts et use la garde, sa lame de lumière glisse sur le sol et son jugement d'argent frappe de très loin.",
    quote: "J'ai juré de ne jamais reculer. Tu viens de voir pourquoi.",
    look: { model: "duel_knight", height: 1.74 },
    idle: "Sword_Idle",
    winClip: "Bow",
    introClip: "Bow",
    art: { clip: "Sword_Heavy_Combo", t: 0.3 },
    emblem: "誓",
    voice: { id: "f2", pitch: 0.9 },
    color: "#7c9cff",
    health: 1000,
    walk: 3.1,
    back: 2.7,
    jump: 8.6,
    stats: { power: 4, speed: 3, range: 4 },
    moves: {
      light: { name: "Taille rapide", clip: "Sword_Regular_A", startup: 6, active: 3, recovery: 10, damage: 52, reach: [0.3, 1.45], hitstun: 15, blockstun: 10, push: 0.35 },
      heavy: { name: "Fendoir", clip: "Sword_Regular_C", startup: 13, active: 5, recovery: 19, damage: 135, reach: [0.3, 1.75], hitstun: 24, blockstun: 16, push: 0.8, knockdown: true },
      special: { name: "Estoc du serment", clip: "Sword_Dash", startup: 10, active: 10, recovery: 20, damage: 110, reach: [0.1, 1.5], hitstun: 22, blockstun: 15, push: 0.8, lunge: 2.6, armor: true, guardCrush: 2 },
      tech: { name: "Lame de lumière", clip: "Sword_Regular_B", startup: 15, active: 1, recovery: 22, damage: 96, reach: [0, 0], hitstun: 22, blockstun: 14, push: 0.6, projectile: { speed: 8, life: 110, kind: "wave", size: 0.6, y: 0.9 } },
      rise: { name: "Botte montante", clip: "Kick_Push", startup: 4, active: 10, recovery: 24, damage: 120, reach: [0.1, 1.2], hitstun: 28, blockstun: 16, push: 0.8, launch: 7, invuln: [0, 5], knockdown: true },
      super: { name: "Jugement d'argent", clip: "Sword_Heavy_Combo", startup: 10, active: 20, recovery: 30, damage: 320, reach: [0.2, 2.8], hitstun: 40, blockstun: 20, push: 1.3, hits: 3, armor: true, invuln: [0, 10], knockdown: true },
      rev: { name: "Parade du serment", clip: "Sword_Block", startup: 4, active: 16, recovery: 24, damage: 130, reach: [0, 1.6], hitstun: 30, blockstun: 0, push: 1, counter: true, knockdown: true },
      command: { name: "Taille plongeante", clip: "Sword_Regular_B", startup: 20, active: 4, recovery: 16, damage: 80, reach: [0.3, 1.8], hitstun: 20, blockstun: 11, push: 0.5, level: "high" },
    },
  },
};

/** Coups communs : bas et balayage tirés des coups rapide et fort, projection selon la puissance. */
/** Renforcée : plus rapide, plus forte, un coup de plus, renverse ; blindée au corps à corps, tir plus vif et plus gros. */
function reinforce(mv: Move): Move {
  const startup = Math.max(Math.min(3, mv.startup), mv.startup - 2);
  return {
    ...mv,
    ex: true,
    startup,
    damage: Math.round(mv.damage * 1.3),
    hits: (mv.hits ?? 1) + 1,
    active: mv.active + (mv.counter ? 8 : mv.hits || mv.projectile ? 0 : 4),
    hitstun: mv.hitstun + 4,
    knockdown: true,
    guardCrush: (mv.guardCrush ?? 1) * 1.5,
    ...(mv.invuln ? { invuln: [mv.invuln[0], mv.invuln[1] + 4] as [number, number] } : mv.projectile || mv.counter ? {} : { armor: true }),
    ...(mv.projectile ? { projectile: { ...mv.projectile, speed: mv.projectile.speed * 1.25, size: mv.projectile.size * 1.25 } } : {}),
  };
}

function complete(d: FighterData): FighterDef {
  const { light, heavy } = d.moves;
  return {
    ...d,
    moves: {
      ...d.moves,
      exSpecial: reinforce(d.moves.special),
      exTech: reinforce(d.moves.tech),
      exRise: reinforce(d.moves.rise),
      exRev: reinforce(d.moves.rev),
      // Un coup de pied ne se donne pas accroupi : le coup bas reprend alors un jab.
      low: { name: "Coup bas", clip: `Crouch:${light.clip.startsWith("Kick_") ? "Jab" : light.clip}`, startup: light.startup, active: light.active, recovery: light.recovery + 1, damage: Math.round(light.damage * 0.8), reach: [light.reach[0], light.reach[1]], hitstun: light.hitstun, blockstun: light.blockstun, push: light.push, level: "low" },
      sweep: { name: "Balayage", clip: "Slide_Start", startup: heavy.startup + 2, active: 6, recovery: heavy.recovery + 8, damage: Math.round(heavy.damage * 0.7), reach: [0.2, Math.max(1.5, heavy.reach[1])], hitstun: 0, blockstun: heavy.blockstun, push: 0.6, level: "low", knockdown: true },
      throw: { name: "Projection", clip: "Push_Loop", startup: 4, active: 2, recovery: 26, damage: 100 + d.stats.power * 10, reach: [0, 0.95], hitstun: 0, blockstun: 0, push: 1.6, knockdown: true, grab: true },
    },
  };
}

export const FIGHTERS = Object.fromEntries(Object.entries(DATA).map(([id, d]) => [id, complete(d)])) as Record<FighterId, FighterDef>;
export const FIGHTER_IDS = Object.keys(FIGHTERS) as FighterId[];

/** « de Sora », « d'Elle » : élision devant une voyelle. */
export const ofName = (name: string) => (/^[aeiouyéèêàâîôû]/i.test(name) ? `d'${name}` : `de ${name}`);
export const MOVE_IDS: MoveId[] = ["light", "heavy", "special", "tech", "rise", "rev", "command", "super", "low", "sweep", "throw", "exSpecial", "exTech", "exRise", "exRev"];
/** Technique renforcée correspondant à une technique. */
export const EX_OF: Partial<Record<MoveId, ExMoveId>> = { special: "exSpecial", tech: "exTech", rise: "exRise", rev: "exRev" };
