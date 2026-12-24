import { DurableObject } from "cloudflare:workers";
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, isRoomCode, type DuelServerMessage, type ServerMessage } from "@nexus/shared-types";
import { createDuel, disconnectDuelist, expireDuel, handleDuel, nextDuelDeadline, parseDuelMessage, type DuelData, type DuelEffect } from "./duel-room";
import { createRoom, disconnect, expire, handle, nextDeadline, parseMessage, type Effect, type RoomData } from "./room";

export interface Env {
  ROOMS: DurableObjectNamespace<GolfRoom>;
  DUELS: DurableObjectNamespace<DuelRoom>;
  /** Origines autorisées, séparées par des virgules. */
  ALLOWED_ORIGINS: string;
}

const MESSAGES_PER_SECOND = 20;

interface Attachment {
  token: string;
}

export class GolfRoom extends DurableObject<Env> {
  private room: RoomData | null = null;
  private readonly rate = new Map<WebSocket, { second: number; count: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    void ctx.blockConcurrencyWhile(async () => {
      this.room = (await ctx.storage.get<RoomData>("room")) ?? null;
    });
  }

  async init(code: string, course: string, salon = false): Promise<boolean> {
    if (this.room) return false;
    this.room = createRoom(code, course, Date.now(), salon);
    await this.save();
    return true;
  }

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") return new Response("WebSocket attendu", { status: 426 });
    if (!this.room) return new Response("Salle introuvable", { status: 404 });
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    const room = this.room;
    if (!room) return ws.close(4404, "Salle fermée");
    if (typeof data !== "string" || this.flooding(ws)) return ws.close(4400, "Message refusé");
    const msg = parseMessage(data);
    if (!msg) return send(ws, { type: "error", code: "invalid" });
    const token = (ws.deserializeAttachment() as Attachment | null)?.token ?? null;
    await this.apply(ws, handle(room, token, msg, () => crypto.randomUUID()));
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    await this.left(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.left(ws);
  }

  override async alarm(): Promise<void> {
    if (!this.room) return;
    const { effects, dead } = expire(this.room, Date.now());
    if (dead) {
      for (const ws of this.ctx.getWebSockets()) ws.close(4410, "Salle expirée");
      this.room = null;
      await this.ctx.storage.deleteAll();
      return;
    }
    await this.apply(null, effects);
  }

  private async left(ws: WebSocket): Promise<void> {
    this.rate.delete(ws);
    const token = (ws.deserializeAttachment() as Attachment | null)?.token;
    if (!this.room || !token) return;
    // Un même joueur peut s'être reconnecté sur une autre socket entre-temps.
    const stillHere = this.ctx.getWebSockets().some((o) => o !== ws && (o.deserializeAttachment() as Attachment | null)?.token === token);
    if (!stillHere) await this.apply(null, disconnect(this.room, token, Date.now()));
  }

  private flooding(ws: WebSocket): boolean {
    const second = Math.floor(Date.now() / 1000);
    const r = this.rate.get(ws);
    if (!r || r.second !== second) {
      this.rate.set(ws, { second, count: 1 });
      return false;
    }
    return ++r.count > MESSAGES_PER_SECOND;
  }

  private async apply(ws: WebSocket | null, effects: Effect[]): Promise<void> {
    for (const e of effects) {
      if (e.kind === "bind" && ws) ws.serializeAttachment({ token: e.token } satisfies Attachment);
      else if (e.kind === "reply" && ws) send(ws, e.message);
      else if (e.kind === "reseat")
        for (const other of this.ctx.getWebSockets()) {
          const token = (other.deserializeAttachment() as Attachment | null)?.token;
          const seat = this.room?.players.findIndex((p) => p.token === token) ?? -1;
          if (seat >= 0) send(other, { type: "seat", seat });
        }
      else if (e.kind === "screen")
        for (const other of this.ctx.getWebSockets()) {
          if ((other.deserializeAttachment() as Attachment | null)?.token === this.room?.salon?.token) send(other, e.message);
        }
      else if (e.kind === "broadcast")
        for (const other of this.ctx.getWebSockets()) if (other.deserializeAttachment()) send(other, e.message);
    }
    await this.save();
  }

  private async save(): Promise<void> {
    if (!this.room) return;
    await this.ctx.storage.put("room", this.room);
    await this.ctx.storage.setAlarm(nextDeadline(this.room));
  }
}

/** Entrées image par image, regroupées par deux : 30 messages par seconde, plus les empreintes. */
const DUEL_MESSAGES_PER_SECOND = 45;

/** Salle de duel : deux joueurs, entrées relayées. Les entrées du combat restent en mémoire, l'objet ne s'endort pas pendant un combat. */
export class DuelRoom extends DurableObject<Env> {
  private room: DuelData | null = null;
  private readonly rate = new Map<WebSocket, { second: number; count: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    void ctx.blockConcurrencyWhile(async () => {
      const stored = await ctx.storage.get<DuelData>("room");
      this.room = stored ? { ...stored, inputs: [[], []] } : null;
    });
  }

  async init(code: string): Promise<boolean> {
    if (this.room) return false;
    this.room = createDuel(code, Date.now());
    await this.save();
    return true;
  }

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") return new Response("WebSocket attendu", { status: 426 });
    if (!this.room) return new Response("Salle introuvable", { status: 404 });
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    const room = this.room;
    if (!room) return ws.close(4404, "Salle fermée");
    if (typeof data !== "string" || limited(this.rate, ws, DUEL_MESSAGES_PER_SECOND)) return ws.close(4400, "Message refusé");
    const msg = parseDuelMessage(data);
    if (!msg) return sendDuel(ws, { type: "error", code: "invalid" });
    const token = (ws.deserializeAttachment() as Attachment | null)?.token ?? null;
    // Les entrées et empreintes ne changent rien qui mérite d'être écrit.
    await this.apply(ws, handleDuel(room, token, msg, () => crypto.randomUUID()), msg.type !== "input" && msg.type !== "hash");
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    await this.left(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.left(ws);
  }

  override async alarm(): Promise<void> {
    if (!this.room) return;
    const { effects, dead } = expireDuel(this.room, Date.now());
    if (dead) {
      for (const ws of this.ctx.getWebSockets()) ws.close(4410, "Salle expirée");
      this.room = null;
      await this.ctx.storage.deleteAll();
      return;
    }
    await this.apply(null, effects, true);
  }

  private async left(ws: WebSocket): Promise<void> {
    this.rate.delete(ws);
    const token = (ws.deserializeAttachment() as Attachment | null)?.token;
    if (!this.room || !token) return;
    const stillHere = this.ctx.getWebSockets().some((o) => o !== ws && (o.deserializeAttachment() as Attachment | null)?.token === token);
    if (!stillHere) await this.apply(null, disconnectDuelist(this.room, token, Date.now()), true);
  }

  private async apply(ws: WebSocket | null, effects: DuelEffect[], persist: boolean): Promise<void> {
    for (const e of effects) {
      if (e.kind === "bind" && ws) ws.serializeAttachment({ token: e.token } satisfies Attachment);
      else if (e.kind === "reply" && ws) sendDuel(ws, e.message);
      else if (e.kind === "broadcast" || e.kind === "others")
        for (const other of this.ctx.getWebSockets()) if (other.deserializeAttachment() && (e.kind === "broadcast" || other !== ws)) sendDuel(other, e.message);
    }
    if (persist) await this.save();
  }

  private async save(): Promise<void> {
    if (!this.room) return;
    await this.ctx.storage.put("room", { ...this.room, inputs: [[], []] });
    await this.ctx.storage.setAlarm(nextDuelDeadline(this.room));
  }
}

function limited(rate: Map<WebSocket, { second: number; count: number }>, ws: WebSocket, max: number): boolean {
  const second = Math.floor(Date.now() / 1000);
  const r = rate.get(ws);
  if (!r || r.second !== second) {
    rate.set(ws, { second, count: 1 });
    return false;
  }
  return ++r.count > max;
}

function sendDuel(ws: WebSocket, message: DuelServerMessage): void {
  try {
    ws.send(JSON.stringify(message));
  } catch {
    // Socket déjà fermée : la déconnexion est traitée par webSocketClose.
  }
}

function send(ws: WebSocket, message: ServerMessage): void {
  try {
    ws.send(JSON.stringify(message));
  } catch {
    // Socket déjà fermée : la déconnexion est traitée par webSocketClose.
  }
}

function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(ROOM_CODE_LENGTH));
  return Array.from(bytes, (b) => ROOM_CODE_ALPHABET[b % ROOM_CODE_ALPHABET.length]).join("");
}

function corsHeaders(origin: string | null, env: Env): Record<string, string> | null {
  const allowed = env.ALLOWED_ORIGINS.split(",").map((o) => o.trim());
  if (!origin || !allowed.includes(origin)) return null;
  return { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type", Vary: "Origin" };
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    const cors = corsHeaders(request.headers.get("Origin"), env);
    if (url.pathname === "/health") return new Response("ok");
    if (!cors) return new Response("Origine refusée", { status: 403 });

    if (url.pathname === "/rooms") {
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
      if (request.method !== "POST") return new Response(null, { status: 405, headers: cors });
      const body = (await request.json().catch(() => ({}))) as { course?: unknown; salon?: unknown };
      const course = typeof body.course === "string" ? body.course : "";
      const salon = body.salon === true;
      for (let attempt = 0; attempt < 5; attempt++) {
        const code = newCode();
        if (await env.ROOMS.get(env.ROOMS.idFromName(code)).init(code, course, salon)) return Response.json({ code }, { status: 201, headers: cors });
      }
      return new Response(null, { status: 503, headers: cors });
    }

    if (url.pathname === "/duels") {
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
      if (request.method !== "POST") return new Response(null, { status: 405, headers: cors });
      for (let attempt = 0; attempt < 5; attempt++) {
        const code = newCode();
        if (await env.DUELS.get(env.DUELS.idFromName(code)).init(code)) return Response.json({ code }, { status: 201, headers: cors });
      }
      return new Response(null, { status: 503, headers: cors });
    }
    const duel = /^\/duels\/([A-Z0-9]+)$/.exec(url.pathname);
    if (duel && isRoomCode(duel[1]!)) return env.DUELS.get(env.DUELS.idFromName(duel[1]!)).fetch(request);

    const match = /^\/rooms\/([A-Z0-9]+)$/.exec(url.pathname);
    if (match && isRoomCode(match[1]!)) return env.ROOMS.get(env.ROOMS.idFromName(match[1]!)).fetch(request);
    return new Response("Introuvable", { status: 404, headers: cors });
  },
} satisfies ExportedHandler<Env>;
