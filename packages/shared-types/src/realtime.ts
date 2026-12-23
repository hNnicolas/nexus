/** Protocole des salles en ligne : le serveur ordonne et relaie, chaque client rejoue la même physique. */

export const ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_LENGTH = 5;
export const ROOM_MAX_PLAYERS = 4;
export const PLAYER_NAME_MAX = 16;
/** Siège de l'écran partagé d'un salon : il affiche la partie et ne joue pas. */
export const SCREEN_SEAT = -1;

/** Mode salon : l'écran diffuse aux téléphones l'état utile à leur manette. */
export interface SalonStatus {
  active: number;
  hole: number;
  holes: number;
  aiming: boolean;
  finished: boolean;
  strokes: number[];
}

export type LogEntry =
  | { type: "shot"; seat: number; hole: number; tick: number; vx: number; vz: number }
  /** Le joueur a quitté la partie : ses trous restants sont comptés à la limite de coups. */
  | { type: "forfeit"; seat: number };

export interface RoomPlayer {
  seat: number;
  name: string;
  connected: boolean;
  forfeited: boolean;
}

export interface RoomInfo {
  code: string;
  course: string;
  phase: "lobby" | "playing";
  host: number;
  players: RoomPlayer[];
  /** Salon : un grand écran affiche la partie, les téléphones servent de manettes. */
  salon?: boolean;
  /** Salon : l'écran est connecté. */
  screen?: boolean;
}

export type ClientMessage =
  | { type: "join"; name: string; token?: string; screen?: boolean }
  | { type: "course"; course: string }
  | { type: "start" }
  /** `seat` : l'écran d'un salon joue pour le téléphone du joueur actif. */
  | { type: "shot"; hole: number; tick: number; vx: number; vz: number; seat?: number }
  /** Manette d'un salon : rotation de visée depuis le dernier envoi, puissance, frappe. */
  | { type: "aim"; dx: number; power: number; fire: boolean }
  | { type: "status"; status: SalonStatus };

export type RoomErrorCode = "not-found" | "full" | "started" | "invalid" | "not-host" | "too-few" | "limit";

export type ServerMessage =
  | { type: "welcome"; seat: number; token: string; room: RoomInfo; log: LogEntry[] }
  | { type: "room"; room: RoomInfo }
  /** Nouveau siège après le départ d'un joueur de la salle d'attente. */
  | { type: "seat"; seat: number }
  | { type: "entry"; index: number; entry: LogEntry }
  | { type: "aim"; seat: number; dx: number; power: number; fire: boolean }
  | { type: "status"; status: SalonStatus }
  | { type: "error"; code: RoomErrorCode };

export function isRoomCode(value: string): boolean {
  if (value.length !== ROOM_CODE_LENGTH) return false;
  for (const c of value) if (!ROOM_CODE_ALPHABET.includes(c)) return false;
  return true;
}
