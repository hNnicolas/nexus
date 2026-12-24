import { NetLink } from "@nexus/lantern-duel";
import type { DuelClientMessage, DuelErrorCode, DuelRoomInfo, DuelServerMessage } from "@nexus/shared-types";
import { REALTIME_URL, type RoomStatus } from "@/lib/realtime";

const PING_MS = 25_000;
const RETRY_MS = [500, 1000, 2000, 4000, 8000];

export interface DuelSnapshot {
  status: RoomStatus;
  seat: 0 | 1 | null;
  room: DuelRoomInfo | null;
  error: DuelErrorCode | "network" | "desync" | null;
  /** Lien réseau du combat en cours. */
  fight: { match: number; link: NetLink } | null;
}

export async function createDuelRoom(): Promise<string> {
  if (!REALTIME_URL) throw new Error("realtime disabled");
  const res = await fetch(`${REALTIME_URL}/duels`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  if (!res.ok) throw new Error(`duel ${res.status}`);
  return ((await res.json()) as { code: string }).code;
}

export const duelTokenKey = (code: string) => `nexus:duel:${code}`;

/** Connexion à une salle de duel : reconnexion avec le jeton du siège, lien réseau recréé à chaque combat. */
export class DuelClient {
  private ws: WebSocket | null = null;
  private snapshot: DuelSnapshot = { status: "connecting", seat: null, room: null, error: null, fight: null };
  private readonly listeners = new Set<() => void>();
  /** Entrées reçues avant que le combat ne soit monté (welcome, adversaire plus rapide). */
  private early: { match: number; inputs: [number[], number[]] } | null = null;
  private attempt = 0;
  private ping: ReturnType<typeof setInterval> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private closed = false;

  constructor(
    readonly code: string,
    private readonly name: string,
  ) {
    this.open();
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getSnapshot = () => this.snapshot;

  send(message: DuelClientMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(message));
  }

  close(): void {
    this.closed = true;
    this.clearTimers();
    this.ws?.close(1000);
    sessionStorage.removeItem(duelTokenKey(this.code));
    this.set({ status: "closed" });
  }

  private set(patch: Partial<DuelSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const l of this.listeners) l();
  }

  private clearTimers() {
    if (this.ping) clearInterval(this.ping);
    if (this.retry) clearTimeout(this.retry);
    this.ping = this.retry = null;
  }

  private open() {
    const ws = new WebSocket(`${REALTIME_URL!.replace(/^http/, "ws")}/duels/${this.code}`);
    this.ws = ws;
    ws.onopen = () => {
      const token = sessionStorage.getItem(duelTokenKey(this.code));
      ws.send(JSON.stringify({ type: "join", name: this.name, ...(token ? { token } : {}) } satisfies DuelClientMessage));
      this.ping = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send("ping"), PING_MS);
    };
    ws.onmessage = (event) => {
      if (event.data === "pong" || typeof event.data !== "string") return;
      this.receive(JSON.parse(event.data) as DuelServerMessage);
    };
    ws.onclose = (event) => {
      this.clearTimers();
      if (this.closed) return;
      if (event.code >= 4000 || this.attempt >= RETRY_MS.length) {
        this.set({ status: "closed", error: this.snapshot.error ?? "network" });
        return;
      }
      this.set({ status: "reconnecting" });
      this.retry = setTimeout(() => this.open(), RETRY_MS[this.attempt++]);
    };
  }

  /** Monte le lien du combat `room.match` s'il n'existe pas encore ; le retire hors combat. */
  private syncFight(room: DuelRoomInfo, seat: 0 | 1): DuelSnapshot["fight"] {
    if (room.phase !== "fighting") {
      this.early = null;
      return null;
    }
    const current = this.snapshot.fight;
    if (current?.match === room.match) return current;
    const match = room.match;
    const resume = this.early?.match === match ? this.early.inputs : undefined;
    this.early = null;
    const link = new NetLink(
      seat,
      {
        inputs: (from, masks) => this.send({ type: "input", match, from, masks }),
        hash: (frame, hash) => this.send({ type: "hash", match, frame, hash }),
        desync: () => this.set({ error: "desync" }),
      },
      resume,
    );
    return { match, link };
  }

  private receive(msg: DuelServerMessage) {
    switch (msg.type) {
      case "welcome": {
        sessionStorage.setItem(duelTokenKey(this.code), msg.token);
        this.attempt = 0;
        const current = this.snapshot.fight;
        if (msg.room.phase === "fighting" && current?.match === msg.room.match) {
          // Reconnexion pendant le combat : on complète les entrées adverses et on renvoie les nôtres perdues en route.
          const other = (1 - msg.seat) as 0 | 1;
          current.link.receive(other, 0, msg.inputs[other]);
          current.link.resend(msg.inputs[msg.seat].length);
        } else if (msg.room.phase === "fighting") this.early = { match: msg.room.match, inputs: msg.inputs };
        this.set({ status: "open", seat: msg.seat, room: msg.room, error: null, fight: this.syncFight(msg.room, msg.seat) });
        break;
      }
      case "room":
        this.set({ room: msg.room, ...(this.snapshot.seat !== null ? { fight: this.syncFight(msg.room, this.snapshot.seat) } : {}) });
        break;
      case "input": {
        const fight = this.snapshot.fight;
        if (fight?.match === msg.match) fight.link.receive(msg.seat, msg.from, msg.masks);
        else if (msg.match === (this.snapshot.room?.match ?? -1) + 1 || msg.match === this.snapshot.room?.match) {
          // L'adversaire a commencé avant que la salle ne nous annonce le combat.
          const early = this.early?.match === msg.match ? this.early : (this.early = { match: msg.match, inputs: [[], []] });
          const list = early.inputs[msg.seat];
          if (msg.from <= list.length) list.push(...msg.masks.slice(list.length - msg.from));
        }
        break;
      }
      case "hash":
        if (this.snapshot.fight?.match === msg.match) this.snapshot.fight.link.receiveHash(msg.frame, msg.hash);
        break;
      case "error":
        this.set({ error: msg.code });
        if (this.snapshot.seat === null) this.close();
        break;
    }
  }
}
