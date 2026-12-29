import { TRACKS } from "@nexus/kart-universe/tracks";
import { COURSES, coursePar } from "@nexus/mini-golf-world/courses";
import type { GameGenre, GameManifest, GameSlug } from "@nexus/shared-types";

/**
 * Catalogue statique en attendant l'API : quatre jeux sont jouables aujourd'hui,
 * les autres sont annoncés avec leur statut réel.
 */
export const GAMES: readonly GameManifest[] = [
  {
    slug: "mini-golf-world",
    title: "Mini Golf World",
    tagline: "Quatre parcours, du lagon tropical aux néons de la ville, une vraie physique de balle.",
    description:
      "Quatre parcours de mini-golf en 3D : Tropical Island et le Récif de Corail au milieu d'un lagon turquoise, la Forêt Enchantée, ses champignons lumineux et son pont sans bordures, puis Neon City, de nuit, face aux tours de la baie. Rampes, échangeur, épingle, moulins et rebonds sur les bordures. Chaque coup est simulé par un moteur physique : pentes, friction et rebonds décident de la trajectoire. Seul pour le classement, ou jusqu'à quatre, sur le même écran ou chacun sur son appareil.",
    genre: "sports",
    availability: "playable",
    modes: ["solo", "multiplayer"],
    players: { min: 1, max: 4 },
    controls: ["mouse", "touch", "keyboard", "gamepad"],
    palette: { from: "#0b5e86", via: "#2fa58f", to: "#f3e3c4", accent: "#69D9E8" },
    features: ["4 parcours · 12 trous", "Physique Rapier", "Obstacles rotatifs", "Classement vérifié", "Jusqu'à 4 joueurs, en local ou en ligne"],
    sdkVersion: "0.2.0",
  },
  {
    slug: "kart-universe",
    title: "Kart Universe",
    tagline: "Course arcade contre quatre pilotes : drift, mini-turbo et tapis d'accélération.",
    description:
      "Trois tours de la Boucle Aurora au coucher du soleil, face à quatre pilotes au style différent. Maintenez le drift dans les virages pour charger un mini-turbo, visez les tapis fléchés, évitez l'herbe. Chaque kart est simulé à 60 images par seconde par une physique arcade déterministe : la même course se rejoue à l'identique, base des futurs contre-la-montre classés.",
    genre: "racing",
    availability: "playable",
    modes: ["solo"],
    players: { min: 1, max: 1 },
    controls: ["keyboard", "touch", "gamepad"],
    palette: { from: "#2a0f45", via: "#9A75FF", to: "#ff6a3d", accent: "#ffb347" },
    features: ["Drift & mini-turbo", "4 pilotes IA", "Boucle Aurora · 3 tours"],
    sdkVersion: "0.1.0",
  },
  {
    slug: "kawaii-town",
    title: "Sakura World",
    tagline: "Un village japonais à explorer : habitants, missions, animaux, et le défi Matsuri pour les plus pressés.",
    description:
      "Sakura World est un petit monde ouvert japonais : gare et métro, place de Hachikō, shōtengai, vieille ville et jardin, carrefour des néons, colline du sanctuaire avec son torii, sa pagode et ses érables. Momo, Hana, Kaito, Yuki et Ren vivent leur journée et vous confient huit missions : retrouver le chat fugueur, livrer un bento au temple, suivre un renard jusqu'à sa cachette, pêcher une carpe koï… Cultivez navets et potirons au potager, ramassez pétales, fleurs et pièces, faites vos courses, débloquez de nouveaux personnages, et reprenez votre partie quand vous voulez. Le jour se lève et se couche, les lanternes s'allument le soir. Pour un défi chronométré, le mode Matsuri vous laisse quatre minutes pour servir les stands du festival.",
    genre: "casual",
    availability: "playable",
    modes: ["solo"],
    players: { min: 1, max: 1 },
    controls: ["keyboard", "touch", "gamepad"],
    palette: { from: "#ff9ec7", via: "#ffd6e7", to: "#9fe3d0", accent: "#ff7eb6" },
    features: ["Monde ouvert et 5 habitants", "8 missions, sac et boutique", "Pêche à l'étang et potager", "Saisons, pluie et neige", "Cycle jour/nuit, sauvegarde", "Défi Matsuri chronométré"],
    sdkVersion: "0.1.0",
  },
  {
    slug: "lantern-duel",
    title: "Lantern Duel",
    tagline: "Duels en deux manches gagnantes, du dojo aux lanternes au grand cerisier.",
    description:
      "Un jeu de combat en 3D vu de côté. Dix-huit combattants originaux, chacun avec son style : Tetsu le moine et sa vague de ki, Brann le boxeur, Telimia la dame aux roses, Kaede la kunoichi, Sora et ses shuriken, Shin l'agent cybernétique, Runa la guerrière des steppes, Mika et ses disques tranchants, Elle l'éclaireuse tactique, Akane la samouraï au sabre rengainé, Shura l'oni en armure, Ayame et ses kunaïs, Gorō le rōnin, Rin la griffe du singe, Vesna la chasseresse ailée, Diane la chevalière, Taila la messagère de l'orage et Kayn, la voix interdite. Coups rapides et coups forts, attaque spéciale, deux techniques par combattant (boules de feu, ondes de choc, uppercuts aériens), garde haute et basse, projections, esquive, manipulations en quart de cercle, enchaînements de coups annulés, contres, jongles, étourdissement, bris de garde et jauge de furie pour une attaque ultime. Quatre arènes : dojo des lanternes, sanctuaire du crépuscule, temple des nuages et grand cerisier. Affrontez l'ordinateur en trois niveaux de difficulté, enchaînez le mode arcade, entraînez-vous ou défiez un ami.",
    genre: "fighting",
    availability: "playable",
    modes: ["solo", "multiplayer"],
    players: { min: 1, max: 2 },
    controls: ["keyboard", "touch", "gamepad"],
    palette: { from: "#1b1534", via: "#5a2a4a", to: "#ffb46b", accent: "#ffb46b" },
    features: ["18 combattants originaux", "4 arènes", "Gardes haute et basse, projections, enchaînements et jongles", "Étourdissement et bris de garde", "Jauge de furie et attaques ultimes", "Contre l'ordinateur ou à deux", "Modes arcade et entraînement (données d'image, entrées, partenaire enregistrable)"],
    sdkVersion: "0.1.0",
  },
  {
    slug: "party-rush",
    title: "Party Rush",
    tagline: "Épreuves éclair, plateformes qui tombent et arènes de couleurs.",
    description:
      "Un party game en ligne de 2 à 12 joueurs : courses d'obstacles, plateformes qui s'effondrent et arènes de survie, avec une synchronisation autoritaire côté serveur.",
    genre: "party",
    availability: "in-development",
    modes: ["multiplayer"],
    players: { min: 2, max: 12 },
    controls: ["keyboard", "gamepad", "touch"],
    palette: { from: "#ff4f8b", via: "#ffd166", to: "#3ad1ff", accent: "#ffd166" },
    features: ["5 mini-jeux", "Lobby & matchmaking", "Mode spectateur"],
    sdkVersion: "0.1.0",
  },
  {
    slug: "dungeon-zero",
    title: "Dungeon Zero",
    tagline: "Donjons assemblés procéduralement, combat nerveux, loot.",
    description:
      "Un dungeon crawler en fantasy sombre : quatre classes, des ennemis aux comportements distincts, des boss, de l'équipement et une progression, en solo ou en coopération.",
    genre: "action-rpg",
    availability: "in-development",
    modes: ["solo", "coop"],
    players: { min: 1, max: 4 },
    controls: ["keyboard", "mouse", "gamepad"],
    palette: { from: "#0d0a0a", via: "#5b1a1a", to: "#B58B5B", accent: "#e0a35a" },
    features: ["4 classes", "Boss", "Coopération"],
    sdkVersion: "0.1.0",
  },
  {
    slug: "neocity",
    title: "NeoCity",
    tagline: "Bâtir une ville futuriste et équilibrer énergie, eau et transports.",
    description:
      "Une simulation urbaine : placement de bâtiments, réseaux d'électricité et d'eau, transports, population, économie et satisfaction, avec sauvegarde des villes.",
    genre: "strategy",
    availability: "in-development",
    modes: ["solo"],
    players: { min: 1, max: 1 },
    controls: ["mouse", "keyboard"],
    palette: { from: "#06141f", via: "#1C2330", to: "#69D9E8", accent: "#7cf0c4" },
    features: ["Construction", "Ressources", "Sauvegardes"],
    sdkVersion: "0.1.0",
  },
];

export const GENRE_LABELS: Record<GameGenre, string> = {
  sports: "Sport",
  racing: "Course",
  party: "Party game",
  "action-rpg": "Action-RPG",
  strategy: "Stratégie",
  casual: "Détente",
  fighting: "Combat",
};

export const MODE_LABELS = { solo: "Solo", multiplayer: "Multijoueur", coop: "Coopération" } as const;
export const CONTROL_LABELS = { keyboard: "Clavier", mouse: "Souris", touch: "Tactile", gamepad: "Manette" } as const;

/** Captures réelles du jeu, uniquement pour les jeux jouables. */
export const COVERS: Partial<Record<GameSlug, { src: string; alt: string }>> = {
  "mini-golf-world": {
    src: "/images/games/mini-golf-world.webp",
    alt: "Capture de Mini Golf World : une piste de gazon bordée de bois sur une île de sable, au milieu d'un lagon turquoise.",
  },
};

export function getGame(slug: string): GameManifest | undefined {
  return GAMES.find((g) => g.slug === slug);
}

/** Parcours classés : leurs scores sont rejoués et validés par l'API avant d'entrer au classement. */
export const RANKED_TRACKS: Partial<Record<GameSlug, readonly { track: string; label: string; unit: string }[]>> = {
  "mini-golf-world": COURSES.map((c) => ({ track: c.id, label: c.name, unit: "coups" })),
};

/** Parcours jouables d'un jeu, chacun avec son lien de lancement. */
export const PLAY_TRACKS: Partial<Record<GameSlug, readonly { id: string; name: string; summary: string; href: string }[]>> = {
  "mini-golf-world": COURSES.map((c) => ({
    id: c.id,
    name: c.name,
    summary: `${c.holes.length} trous · par ${coursePar(c)}`,
    href: `/games/mini-golf-world/play?parcours=${c.id}`,
  })),
  "kart-universe": TRACKS.map((t) => ({
    id: t.id,
    name: t.name,
    summary: `${t.laps} tours · ${t.tagline}`,
    href: `/games/kart-universe/play?circuit=${t.id}`,
  })),
};
