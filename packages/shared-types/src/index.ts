export type GameSlug =
  | "mini-golf-world"
  | "kart-universe"
  | "kawaii-town"
  | "lantern-duel"
  | "party-rush"
  | "dungeon-zero"
  | "neocity";

export type GameGenre = "sports" | "racing" | "party" | "action-rpg" | "strategy" | "casual" | "fighting";

/** playable: jouable dans le navigateur ; in-development: annoncé, pas encore jouable. */
export type GameAvailability = "playable" | "in-development";

export interface GamePalette {
  /** Couleurs CSS utilisées pour l'identité visuelle propre au jeu. */
  from: string;
  via: string;
  to: string;
  accent: string;
}

export interface GameManifest {
  slug: GameSlug;
  title: string;
  tagline: string;
  description: string;
  genre: GameGenre;
  availability: GameAvailability;
  modes: readonly ("solo" | "multiplayer" | "coop")[];
  players: { min: number; max: number };
  controls: readonly ("keyboard" | "mouse" | "touch" | "gamepad")[];
  palette: GamePalette;
  features: readonly string[];
  sdkVersion: string;
}

export interface PlayerProfile {
  id: string;
  displayName: string;
  /** "guest" : profil local non authentifié, rien n'est synchronisé côté serveur. */
  kind: "guest" | "account";
  xp: number;
  level: number;
}

export interface ScoreSubmission {
  game: GameSlug;
  /** Identifiant de parcours / circuit / niveau propre au jeu. */
  track: string;
  score: number;
  /** Ordre de tri : "asc" quand moins c'est mieux (coups, temps). */
  order: "asc" | "desc";
  details?: Record<string, number>;
}

export interface PersonalBest {
  game: GameSlug;
  track: string;
  score: number;
  achievedAt: string;
}

/** id null : partie non classée (mode invité, ou serveur injoignable au lancement). */
export interface RunTicket {
  id: string | null;
}

/**
 * verified : rejouée et validée par le serveur ; local : mode invité, stockée dans le navigateur ;
 * rejected : la preuve ne correspond pas au score ; unavailable : le serveur n'a pas pu être joint.
 */
export type RunStatus = "verified" | "local" | "rejected" | "unavailable";

export interface RunOutcome {
  status: RunStatus;
  personalBest: boolean;
  bestScore: number | null;
  xpGained: number;
  profile: PlayerProfile;
}

export interface LeaderboardEntry {
  rank: number;
  displayName: string;
  score: number;
  achievedAt: string;
}

export interface RunSummary {
  id: string;
  game: GameSlug;
  track: string;
  status: "verified" | "rejected";
  score: number | null;
  personalBest: boolean | null;
  xpGained: number | null;
  finishedAt: string | null;
}
export * from "./realtime";
export * from "./duel";
