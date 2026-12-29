/** Protocole des duels en ligne : le serveur relaie les entrées image par image, chaque client rejoue le même combat. */

/** Entrées regroupées par paquet : moins de messages, au prix d'une image de latence au plus. */
export const DUEL_INPUT_BATCH = 2;
/** Plus grand masque d'entrées accepté (12 bits : directions, boutons et provocation). */
export const DUEL_MASK_MAX = 4095;
export const DUEL_ID_MAX = 16;

export interface DuelPlayer {
  seat: 0 | 1;
  name: string;
  /** Combattant choisi (identifiant du jeu), null tant qu'aucun choix n'est fait. */
  fighter: string | null;
  connected: boolean;
}

export interface DuelRoomInfo {
  code: string;
  phase: "lobby" | "fighting";
  stage: string;
  /** Numéro du combat en cours : il change à chaque revanche. */
  match: number;
  players: DuelPlayer[];
}

export type DuelClientMessage =
  | { type: "join"; name: string; token?: string }
  | { type: "pick"; fighter: string }
  | { type: "stage"; stage: string }
  | { type: "start" }
  /** Entrées des images `from`, `from + 1`… du joueur. */
  | { type: "input"; match: number; from: number; masks: number[] }
  /** Empreinte de l'état du combat à une image donnée, pour détecter une désynchronisation. */
  | { type: "hash"; match: number; frame: number; hash: number }
  /** Fin du combat : retour en salle d'attente pour une revanche. */
  | { type: "lobby" };

export type DuelErrorCode = "not-found" | "full" | "started" | "invalid" | "not-host" | "not-ready";

export type DuelServerMessage =
  /** `inputs` : entrées déjà jouées du combat en cours, pour reprendre après une reconnexion. */
  | { type: "welcome"; seat: 0 | 1; token: string; room: DuelRoomInfo; inputs: [number[], number[]] }
  | { type: "room"; room: DuelRoomInfo }
  | { type: "input"; seat: 0 | 1; match: number; from: number; masks: number[] }
  | { type: "hash"; seat: 0 | 1; match: number; frame: number; hash: number }
  | { type: "error"; code: DuelErrorCode };
