import {
  DUEL_ID_MAX,
  DUEL_INPUT_BATCH,
  DUEL_MASK_MAX,
  PLAYER_NAME_MAX,
  type DuelClientMessage,
  type DuelErrorCode,
  type DuelRoomInfo,
  type DuelServerMessage,
} from "@nexus/shared-types";

export const DUEL_TTL_MS = 2 * 60 * 60 * 1000;
/** Un joueur absent plus longtemps perd sa place (et le combat en cours s'arrête). */
export const DUEL_LEAVE_MS = 45_000;
/** Un combat ne dépasse pas quelques minutes : 15 minutes d'entrées au plus. */
export const DUEL_MAX_FRAMES = 60 * 60 * 15;
const MAX_BATCH = DUEL_INPUT_BATCH * 4;

export interface StoredDuelist {
  seat: 0 | 1;
  name: string;
  token: string;
  fighter: string | null;
  connected: boolean;
  leftAt: number | null;
}

export interface DuelData {
  code: string;
  phase: "lobby" | "fighting";
  stage: string;
  match: number;
  createdAt: number;
  players: StoredDuelist[];
  /** Entrées du combat en cours, par siège (gardées en mémoire, pas en stockage). */
  inputs: [number[], number[]];
}

export type DuelEffect =
  | { kind: "reply"; message: DuelServerMessage }
  | { kind: "broadcast"; message: DuelServerMessage }
  /** Message pour l'autre joueur seulement. */
  | { kind: "others"; message: DuelServerMessage }
  | { kind: "bind"; token: string };

const ID = /^[a-z0-9-]+$/;

export function createDuel(code: string, now: number): DuelData {
  return { code, phase: "lobby", stage: "dojo", match: 0, createdAt: now, players: [], inputs: [[], []] };
}

export function duelInfo(room: DuelData): DuelRoomInfo {
  return {
    code: room.code,
    phase: room.phase,
    stage: room.stage,
    match: room.match,
    players: room.players.map(({ seat, name, fighter, connected }) => ({ seat, name, fighter, connected })),
  };
}

/** L'hôte est le joueur au plus petit siège. */
export const duelHost = (room: DuelData) => room.players.reduce<StoredDuelist | null>((h, p) => (!h || p.seat < h.seat ? p : h), null);

const isMask = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= DUEL_MASK_MAX;
const isFrame = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= DUEL_MAX_FRAMES;
const isId = (v: unknown): v is string => typeof v === "string" && v.length <= DUEL_ID_MAX && ID.test(v);

export function parseDuelMessage(raw: string): DuelClientMessage | null {
  if (raw.length > 512) return null;
  let m: unknown;
  try {
    m = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof m !== "object" || m === null) return null;
  const o = m as Record<string, unknown>;
  switch (o.type) {
    case "join":
      return { type: "join", name: typeof o.name === "string" ? o.name : "", ...(typeof o.token === "string" && o.token.length <= 64 ? { token: o.token } : {}) };
    case "pick":
      return isId(o.fighter) ? { type: "pick", fighter: o.fighter } : null;
    case "stage":
      return isId(o.stage) ? { type: "stage", stage: o.stage } : null;
    case "start":
      return { type: "start" };
    case "lobby":
      return { type: "lobby" };
    case "input": {
      const { match, from, masks } = o;
      if (!Number.isInteger(match) || !isFrame(from) || !Array.isArray(masks) || masks.length < 1 || masks.length > MAX_BATCH || !masks.every(isMask)) return null;
      return { type: "input", match: match as number, from: from as number, masks: masks as number[] };
    }
    case "hash": {
      const { match, frame, hash } = o;
      if (!Number.isInteger(match) || !isFrame(frame) || !Number.isInteger(hash)) return null;
      return { type: "hash", match: match as number, frame: frame as number, hash: hash as number };
    }
    default:
      return null;
  }
}

function cleanName(raw: string, seat: number): string {
  const name = raw.replace(/[\p{Cc}\p{Cf}]/gu, "").trim().slice(0, PLAYER_NAME_MAX);
  return name || `Joueur ${seat + 1}`;
}

const error = (code: DuelErrorCode): DuelEffect[] => [{ kind: "reply", message: { type: "error", code } }];
const update = (room: DuelData): DuelEffect => ({ kind: "broadcast", message: { type: "room", room: duelInfo(room) } });

function welcome(room: DuelData, p: StoredDuelist): DuelEffect[] {
  return [
    { kind: "bind", token: p.token },
    { kind: "reply", message: { type: "welcome", seat: p.seat, token: p.token, room: duelInfo(room), inputs: room.phase === "fighting" ? [room.inputs[0].slice(), room.inputs[1].slice()] : [[], []] } },
    update(room),
  ];
}

function toLobby(room: DuelData) {
  room.phase = "lobby";
  room.inputs = [[], []];
}

/**
 * Applique un message à la salle. `token` est celui lié à la connexion, null avant le "join".
 * Le serveur ne simule rien : il vérifie la forme des entrées, leur continuité, et les relaie.
 */
export function handleDuel(room: DuelData, token: string | null, msg: DuelClientMessage, newToken: () => string): DuelEffect[] {
  if (token === null) {
    if (msg.type !== "join") return error("invalid");
    const back = msg.token ? room.players.find((p) => p.token === msg.token) : undefined;
    if (back) {
      back.connected = true;
      back.leftAt = null;
      return welcome(room, back);
    }
    if (room.phase !== "lobby") return error("started");
    const seat = ([0, 1] as const).find((s) => !room.players.some((p) => p.seat === s));
    if (seat === undefined) return error("full");
    const p: StoredDuelist = { seat, name: cleanName(msg.name, seat), token: newToken(), fighter: null, connected: true, leftAt: null };
    room.players.push(p);
    room.players.sort((a, b) => a.seat - b.seat);
    return welcome(room, p);
  }
  const me = room.players.find((p) => p.token === token);
  if (!me) return error("invalid");

  switch (msg.type) {
    case "join":
      return error("invalid");
    case "pick":
      if (room.phase !== "lobby") return error("started");
      me.fighter = msg.fighter;
      return [update(room)];
    case "stage":
      if (room.phase !== "lobby") return error("started");
      if (duelHost(room) !== me) return error("not-host");
      room.stage = msg.stage;
      return [update(room)];
    case "start":
      if (room.phase !== "lobby") return error("started");
      if (duelHost(room) !== me) return error("not-host");
      if (room.players.length < 2 || room.players.some((p) => !p.connected || !p.fighter)) return error("not-ready");
      room.phase = "fighting";
      room.match++;
      room.inputs = [[], []];
      return [update(room)];
    case "lobby":
      if (room.phase !== "fighting") return [];
      toLobby(room);
      return [update(room)];
    case "input": {
      const list = room.inputs[me.seat];
      // Entrées hors combat, d'un ancien combat ou non contiguës : ignorées sans bruit (paquets en vol lors d'un changement).
      if (room.phase !== "fighting" || msg.match !== room.match || msg.from !== list.length || list.length + msg.masks.length > DUEL_MAX_FRAMES) return [];
      list.push(...msg.masks);
      return [{ kind: "others", message: { type: "input", seat: me.seat, match: msg.match, from: msg.from, masks: msg.masks } }];
    }
    case "hash":
      if (room.phase !== "fighting" || msg.match !== room.match) return [];
      return [{ kind: "others", message: { type: "hash", seat: me.seat, match: msg.match, frame: msg.frame, hash: msg.hash } }];
  }
}

export function disconnectDuelist(room: DuelData, token: string, now: number): DuelEffect[] {
  const p = room.players.find((o) => o.token === token);
  if (!p || !p.connected) return [];
  p.connected = false;
  p.leftAt = now;
  return [update(room)];
}

/** Retire les joueurs partis depuis trop longtemps ; `dead` quand la salle doit disparaître. */
export function expireDuel(room: DuelData, now: number): { effects: DuelEffect[]; dead: boolean } {
  if (now - room.createdAt > DUEL_TTL_MS) return { effects: [], dead: true };
  const gone = room.players.filter((p) => p.leftAt !== null && now - p.leftAt >= DUEL_LEAVE_MS);
  if (!gone.length) return { effects: [], dead: false };
  room.players = room.players.filter((p) => !gone.includes(p));
  if (room.phase === "fighting") toLobby(room);
  return { effects: [update(room)], dead: room.players.length === 0 };
}

export function nextDuelDeadline(room: DuelData): number {
  const leaves = room.players.flatMap((p) => (p.leftAt === null ? [] : [p.leftAt + DUEL_LEAVE_MS]));
  return Math.min(room.createdAt + DUEL_TTL_MS, ...leaves);
}
