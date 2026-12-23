import { getCourse } from "@nexus/mini-golf-world/courses";
import { MAX_SHOT_SPEED, MIN_SHOT_SPEED } from "@nexus/mini-golf-world/rules";
import {
  PLAYER_NAME_MAX,
  ROOM_MAX_PLAYERS,
  SCREEN_SEAT,
  type ClientMessage,
  type LogEntry,
  type RoomErrorCode,
  type RoomInfo,
  type SalonStatus,
  type ServerMessage,
} from "@nexus/shared-types";

export const MAX_LOG = 600;
/** Une partie de 3 trous à 4 joueurs dure quelques minutes : au-delà, la salle est abandonnée. */
export const ROOM_TTL_MS = 3 * 60 * 60 * 1000;
export const FORFEIT_AFTER_MS = 45_000;
const MAX_TICK = 120 * 60 * 60;

export interface StoredPlayer {
  seat: number;
  name: string;
  token: string;
  connected: boolean;
  forfeited: boolean;
  /** Instant de la déconnexion, tant que le joueur n'est pas revenu. */
  leftAt: number | null;
}

export interface RoomData {
  code: string;
  course: string;
  phase: "lobby" | "playing";
  createdAt: number;
  players: StoredPlayer[];
  log: LogEntry[];
  /** Salon : jeton de l'écran partagé, qui seul lance la partie et enregistre les coups. */
  salon?: { token: string | null; connected: boolean };
}

export type Effect =
  | { kind: "reply"; message: ServerMessage }
  | { kind: "broadcast"; message: ServerMessage }
  /** Associe la connexion au jeton du joueur (les sièges sont renumérotés en salle d'attente). */
  | { kind: "bind"; token: string }
  /** Renvoie à chaque connexion son siège, renuméroté. */
  | { kind: "reseat" }
  /** Message réservé à l'écran du salon. */
  | { kind: "screen"; message: ServerMessage };

export function createRoom(code: string, course: string, now: number, salon = false): RoomData {
  return {
    code,
    course: getCourse(course)?.id ?? "tropical-island",
    phase: "lobby",
    createdAt: now,
    players: [],
    log: [],
    ...(salon ? { salon: { token: null, connected: false } } : {}),
  };
}

export function roomInfo(room: RoomData): RoomInfo {
  return {
    code: room.code,
    course: room.course,
    phase: room.phase,
    host: room.salon ? SCREEN_SEAT : (room.players.find((p) => !p.forfeited)?.seat ?? 0),
    players: room.players.map(({ seat, name, connected, forfeited }) => ({ seat, name, connected, forfeited })),
    ...(room.salon ? { salon: true, screen: room.salon.connected } : {}),
  };
}

export function cleanName(raw: unknown, seat: number): string {
  const name = typeof raw === "string" ? raw.replace(/[\p{Cc}\p{Cf}]/gu, "").trim().slice(0, PLAYER_NAME_MAX) : "";
  return name || `Joueur ${seat + 1}`;
}

/** Valide un message brut ; null si sa forme est invalide. */
export function parseMessage(raw: string): ClientMessage | null {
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
      return {
        type: "join",
        name: typeof o.name === "string" ? o.name : "",
        ...(typeof o.token === "string" && o.token.length <= 64 ? { token: o.token } : {}),
        ...(o.screen === true ? { screen: true } : {}),
      };
    case "course":
      return typeof o.course === "string" ? { type: "course", course: o.course } : null;
    case "start":
      return { type: "start" };
    case "shot": {
      const { hole, tick, vx, vz, seat } = o;
      if (!Number.isInteger(hole) || !Number.isInteger(tick) || typeof vx !== "number" || typeof vz !== "number") return null;
      if (seat !== undefined && !Number.isInteger(seat)) return null;
      return { type: "shot", hole: hole as number, tick: tick as number, vx, vz, ...(seat !== undefined ? { seat: seat as number } : {}) };
    }
    case "aim": {
      const { dx, power, fire } = o;
      if (typeof dx !== "number" || !Number.isFinite(dx) || Math.abs(dx) > 10) return null;
      if (typeof power !== "number" || !(power >= 0 && power <= 1) || typeof fire !== "boolean") return null;
      return { type: "aim", dx, power, fire };
    }
    case "status": {
      const status = parseStatus(o.status);
      return status ? { type: "status", status } : null;
    }
    default:
      return null;
  }
}

const int = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;

function parseStatus(raw: unknown): SalonStatus | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { active, hole, holes, aiming, finished, strokes } = raw as Record<string, unknown>;
  if (!int(active, ROOM_MAX_PLAYERS - 1) || !int(hole, 99) || !int(holes, 99) || typeof aiming !== "boolean" || typeof finished !== "boolean") return null;
  if (!Array.isArray(strokes) || strokes.length > ROOM_MAX_PLAYERS || !strokes.every((n) => int(n, 9999))) return null;
  return { active, hole, holes, aiming, finished, strokes: strokes as number[] };
}

const error = (code: RoomErrorCode): Effect[] => [{ kind: "reply", message: { type: "error", code } }];
const roomUpdate = (room: RoomData): Effect => ({ kind: "broadcast", message: { type: "room", room: roomInfo(room) } });

function append(room: RoomData, entry: LogEntry): Effect {
  room.log.push(entry);
  return { kind: "broadcast", message: { type: "entry", index: room.log.length - 1, entry } };
}

/**
 * Applique un message à la salle. `token` est celui lié à la connexion, null avant le "join".
 * Le serveur ne simule rien : il vérifie la forme des coups et fixe leur ordre.
 */
export function handle(room: RoomData, token: string | null, msg: ClientMessage, newToken: () => string): Effect[] {
  if (token === null) {
    if (msg.type !== "join") return error("invalid");
    if (msg.screen) return joinScreen(room, msg.token, newToken);
    const back = msg.token ? room.players.find((p) => p.token === msg.token && !p.forfeited) : undefined;
    let player = back;
    if (!player) {
      if (room.phase !== "lobby") return error("started");
      if (room.players.length >= ROOM_MAX_PLAYERS) return error("full");
      const s = room.players.length;
      player = { seat: s, name: cleanName(msg.name, s), token: newToken(), connected: true, forfeited: false, leftAt: null };
      room.players.push(player);
    }
    player.connected = true;
    player.leftAt = null;
    return [
      { kind: "bind", token: player.token },
      { kind: "reply", message: { type: "welcome", seat: player.seat, token: player.token, room: roomInfo(room), log: room.log } },
      roomUpdate(room),
    ];
  }

  if (room.salon && token === room.salon.token) return screenAction(room, msg);
  const seat = room.players.findIndex((p) => p.token === token);
  if (seat < 0) return error("invalid");
  if (msg.type === "aim") {
    if (!room.salon || room.phase !== "playing") return error("invalid");
    return [{ kind: "screen", message: { type: "aim", seat, dx: msg.dx, power: msg.power, fire: msg.fire } }];
  }
  if (msg.type === "status") return error("not-host");
  // Dans un salon, l'écran seul choisit le parcours, lance la partie et enregistre les coups.
  if (room.salon && msg.type !== "join") return error("not-host");
  const isHost = roomInfo(room).host === seat;
  switch (msg.type) {
    case "join":
      return error("invalid");
    case "course": {
      if (!isHost) return error("not-host");
      const course = getCourse(msg.course);
      if (room.phase !== "lobby" || !course) return error("invalid");
      room.course = course.id;
      return [roomUpdate(room)];
    }
    case "start":
      if (!isHost) return error("not-host");
      if (room.phase !== "lobby") return error("invalid");
      if (room.players.length < 2) return error("too-few");
      room.phase = "playing";
      return [roomUpdate(room)];
    case "shot":
      return recordShot(room, seat, msg);
  }
}

function recordShot(room: RoomData, seat: number, msg: Extract<ClientMessage, { type: "shot" }>): Effect[] {
  const holes = getCourse(room.course)?.holes.length ?? 0;
  const speed = Math.hypot(msg.vx, msg.vz);
  const valid =
    room.phase === "playing" &&
    msg.hole >= 0 &&
    msg.hole < holes &&
    msg.tick >= 0 &&
    msg.tick <= MAX_TICK &&
    Number.isFinite(speed) &&
    speed >= MIN_SHOT_SPEED * 0.999 &&
    speed <= MAX_SHOT_SPEED * 1.001;
  if (!valid) return error("invalid");
  if (room.log.length >= MAX_LOG) return error("limit");
  return [append(room, { type: "shot", seat, hole: msg.hole, tick: msg.tick, vx: msg.vx, vz: msg.vz })];
}

/** L'écran d'un salon prend sa place, ou la reprend avec son jeton après une coupure. */
function joinScreen(room: RoomData, token: string | undefined, newToken: () => string): Effect[] {
  const salon = room.salon;
  if (!salon) return error("invalid");
  if (salon.token !== null && token !== salon.token) return error("invalid");
  salon.token ??= newToken();
  salon.connected = true;
  return [
    { kind: "bind", token: salon.token },
    { kind: "reply", message: { type: "welcome", seat: SCREEN_SEAT, token: salon.token, room: roomInfo(room), log: room.log } },
    roomUpdate(room),
  ];
}

function screenAction(room: RoomData, msg: ClientMessage): Effect[] {
  switch (msg.type) {
    case "course": {
      const course = getCourse(msg.course);
      if (room.phase !== "lobby" || !course) return error("invalid");
      room.course = course.id;
      return [roomUpdate(room)];
    }
    case "start":
      if (room.phase !== "lobby") return error("invalid");
      if (room.players.length < 1) return error("too-few");
      room.phase = "playing";
      return [roomUpdate(room)];
    case "shot": {
      const player = msg.seat === undefined ? undefined : room.players[msg.seat];
      if (!player || player.forfeited) return error("invalid");
      return recordShot(room, player.seat, msg);
    }
    case "status":
      return [{ kind: "broadcast", message: { type: "status", status: msg.status } }];
    default:
      return error("invalid");
  }
}

export function disconnect(room: RoomData, token: string, now: number): Effect[] {
  if (room.salon && token === room.salon.token) {
    room.salon.connected = false;
    return [roomUpdate(room)];
  }
  const seat = room.players.findIndex((p) => p.token === token);
  const player = room.players[seat];
  if (!player) return [];
  player.connected = false;
  player.leftAt = now;
  if (room.phase === "lobby") {
    // En salle d'attente, partir libère la place : les sièges restent contigus.
    room.players.splice(seat, 1);
    room.players.forEach((p, i) => (p.seat = i));
    return [{ kind: "reseat" }, roomUpdate(room)];
  }
  return [roomUpdate(room)];
}

/** Déclare forfait les joueurs partis depuis trop longtemps ; dead : la salle peut être supprimée. */
export function expire(room: RoomData, now: number): { effects: Effect[]; dead: boolean } {
  if (now - room.createdAt >= ROOM_TTL_MS) return { effects: [], dead: true };
  const effects: Effect[] = [];
  for (const p of room.players) {
    if (room.phase !== "playing" || p.forfeited || p.leftAt === null || p.leftAt + FORFEIT_AFTER_MS > now) continue;
    p.forfeited = true;
    effects.push(append(room, { type: "forfeit", seat: p.seat }));
  }
  if (effects.length) effects.push(roomUpdate(room));
  const dead = !room.salon?.connected && room.players.every((p) => !p.connected && (p.forfeited || room.phase === "lobby"));
  return { effects, dead };
}

/** Prochaine échéance (forfait ou expiration) pour programmer l'alarme. */
export function nextDeadline(room: RoomData): number {
  let next = room.createdAt + ROOM_TTL_MS;
  if (room.phase === "playing")
    for (const p of room.players) if (!p.forfeited && p.leftAt !== null) next = Math.min(next, p.leftAt + FORFEIT_AFTER_MS);
  return next;
}
