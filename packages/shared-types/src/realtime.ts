/** Protocole des salles en ligne : le serveur ordonne et relaie, chaque client rejoue la même physique. */

export const ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_LENGTH = 5;
export const ROOM_MAX_PLAYERS = 4;
export const PLAYER_NAME_MAX = 16;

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
}

export type ClientMessage =
  | { type: "join"; name: string; token?: string }
  | { type: "course"; course: string }
  | { type: "start" }
  | { type: "shot"; hole: number; tick: number; vx: number; vz: number };

export type RoomErrorCode = "not-found" | "full" | "started" | "invalid" | "not-host" | "too-few" | "limit";

export type ServerMessage =
  | { type: "welcome"; seat: number; token: string; room: RoomInfo; log: LogEntry[] }
  | { type: "room"; room: RoomInfo }
  /** Nouveau siège après le départ d'un joueur de la salle d'attente. */
  | { type: "seat"; seat: number }
  | { type: "entry"; index: number; entry: LogEntry }
  | { type: "error"; code: RoomErrorCode };

export function isRoomCode(value: string): boolean {
  if (value.length !== ROOM_CODE_LENGTH) return false;
  for (const c of value) if (!ROOM_CODE_ALPHABET.includes(c)) return false;
  return true;
}
