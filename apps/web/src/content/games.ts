import { TRACKS } from "@nexus/kart-universe/tracks";
import { COURSES, coursePar } from "@nexus/mini-golf-world/courses";
import type { GameGenre, GameManifest, GameSlug } from "@nexus/shared-types";

/**
 * Catalogue statique en attendant l'API : trois jeux sont jouables aujourd'hui,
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
    title: "Kawaii Town",
    tagline: "Une journée de matsuri dans une ville japonaise : servez les stands, collectez les tampons, méritez le feu d'artifice.",
    description:
      "Une vraie petite ville japonaise à parcourir : gare et métro, statue de Hachikō, shōtengai couverte de lanternes, vieille ville au bord du canal, carrefour des néons et colline du sanctuaire avec son grand torii, sa pagode et une allée de stands de fête. De 10 h à 19 h, trois des cinq stands de la ville passent commande à la fois : ramassez fraises, avocats, bols de ramen et takoyaki, puis servez avant que la patience ne s'épuise. Combo jusqu'à ×3, pourboires, rush de midi, turbo aux distributeurs. Trois étoiles à décrocher pour le feu d'artifice du soir, et un carnet de cinq tampons de lieux célèbres qui débloque de nouveaux personnages.",
    genre: "casual",
    availability: "playable",
    modes: ["solo"],
    players: { min: 1, max: 1 },
    controls: ["keyboard", "touch", "gamepad"],
    palette: { from: "#ff9ec7", via: "#ffd6e7", to: "#9fe3d0", accent: "#ff7eb6" },
    features: ["5 quartiers, 5 stands", "3 étoiles et feu d'artifice", "Carnet de tampons et 12 personnages", "Carte et mini-carte"],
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
