import type { ClientMessage, LogEntry, RoomErrorCode, RoomInfo, SalonStatus, ServerMessage } from "@nexus/shared-types";

export const REALTIME_URL = process.env.NEXT_PUBLIC_REALTIME_URL?.replace(/\/$/, "") || null;

const PING_MS = 25_000;
const RETRY_MS = [500, 1000, 2000, 4000, 8000];

export type RoomStatus = "connecting" | "open" | "reconnecting" | "closed";

export interface RoomSnapshot {
  status: RoomStatus;
  seat: number | null;
  room: RoomInfo | null;
  error: RoomErrorCode | "network" | null;
  /** Salon : dernier état de la partie diffusé par l'écran. */
  salon: SalonStatus | null;
}

export type AimMessage = Extract<ServerMessage, { type: "aim" }>;

export async function createRoom(course: string, salon = false): Promise<string> {
  if (!REALTIME_URL) throw new Error("realtime disabled");
  const res = await fetch(`${REALTIME_URL}/rooms`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(salon ? { course, salon } : { course }),
  });
  if (!res.ok) throw new Error(`room ${res.status}`);
  return ((await res.json()) as { code: string }).code;
}

export const tokenKey = (code: string) => `nexus:room:${code}`;

/**
 * Connexion à une salle : se reconnecte seule avec le jeton du siège, conserve le journal reçu
 * et le rejoue aux nouveaux abonnés.
 */
export class RoomClient {
  private ws: WebSocket | null = null;
  private snapshot: RoomSnapshot = { status: "connecting", seat: null, room: null, error: null, salon: null };
  private readonly aimListeners = new Set<(m: AimMessage) => void>();
  private readonly listeners = new Set<() => void>();
  private readonly entryListeners = new Set<(e: LogEntry) => void>();
  private log: LogEntry[] = [];
  private attempt = 0;
  private ping: ReturnType<typeof setInterval> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private closed = false;

  constructor(
    readonly code: string,
    private readonly name: string,
    /** Écran partagé d'un salon : il affiche la partie sans prendre de place de joueur. */
    private readonly screen = false,
  ) {
    this.open();
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getSnapshot = () => this.snapshot;

  /** Reçoit tout le journal déjà connu, puis chaque nouvelle entrée. */
  onEntry(fn: (e: LogEntry) => void): () => void {
    for (const e of this.log) fn(e);
    this.entryListeners.add(fn);
    return () => this.entryListeners.delete(fn);
  }

  /** Salon, côté écran : visée envoyée par les téléphones. */
  onAim(fn: (m: AimMessage) => void): () => void {
    this.aimListeners.add(fn);
    return () => this.aimListeners.delete(fn);
  }

  send(message: ClientMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(message));
  }

  close(): void {
    this.closed = true;
    this.clearTimers();
    this.ws?.close(1000);
    sessionStorage.removeItem(tokenKey(this.code));
    this.set({ status: "closed" });
  }

  private set(patch: Partial<RoomSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const l of this.listeners) l();
  }

  private clearTimers() {
    if (this.ping) clearInterval(this.ping);
    if (this.retry) clearTimeout(this.retry);
    this.ping = this.retry = null;
  }

  private open() {
    const ws = new WebSocket(`${REALTIME_URL!.replace(/^http/, "ws")}/rooms/${this.code}`);
    this.ws = ws;
    ws.onopen = () => {
      const token = sessionStorage.getItem(tokenKey(this.code));
      ws.send(JSON.stringify({ type: "join", name: this.name, ...(token ? { token } : {}), ...(this.screen ? { screen: true } : {}) } satisfies ClientMessage));
      this.ping = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send("ping"), PING_MS);
    };
    ws.onmessage = (event) => {
      if (event.data === "pong" || typeof event.data !== "string") return;
      this.receive(JSON.parse(event.data) as ServerMessage);
    };
    ws.onclose = (event) => {
      this.clearTimers();
      if (this.closed) return;
      // 4xxx : refus explicite du serveur (salle expirée, message invalide) ; inutile d'insister.
      if (event.code >= 4000 || this.attempt >= RETRY_MS.length) {
        this.set({ status: "closed", error: this.snapshot.error ?? "network" });
        return;
      }
      this.set({ status: "reconnecting" });
      this.retry = setTimeout(() => this.open(), RETRY_MS[this.attempt++]);
    };
  }

  private receive(msg: ServerMessage) {
    switch (msg.type) {
      case "welcome": {
        sessionStorage.setItem(tokenKey(this.code), msg.token);
        this.attempt = 0;
        // Après une reconnexion, seules les entrées manquantes sont transmises.
        const fresh = msg.log.slice(this.log.length);
        this.log = msg.log.slice();
        this.set({ status: "open", seat: msg.seat, room: msg.room, error: null });
        for (const e of fresh) for (const l of this.entryListeners) l(e);
        break;
      }
      case "room":
        this.set({ room: msg.room });
        break;
      case "seat":
        this.set({ seat: msg.seat });
        break;
      case "entry":
        if (msg.index !== this.log.length) return;
        this.log.push(msg.entry);
        for (const l of this.entryListeners) l(msg.entry);
        break;
      case "aim":
        for (const l of this.aimListeners) l(msg);
        break;
      case "status":
        this.set({ salon: msg.status });
        break;
      case "error":
        this.set({ error: msg.code });
        if (this.snapshot.seat === null) this.close();
        break;
    }
  }
}
