import { describe, expect, it } from "vitest";
import type { ServerMessage } from "@nexus/shared-types";
import { FORFEIT_AFTER_MS, MAX_LOG, ROOM_TTL_MS, cleanName, createRoom, disconnect, expire, handle, nextDeadline, parseMessage, type Effect, type RoomData } from "../src/room";

let n = 0;
const token = () => `t${++n}`;
const replies = (effects: Effect[]) => effects.flatMap((e) => (e.kind === "reply" ? [e.message] : []));
const bound = (effects: Effect[]) => effects.find((e) => e.kind === "bind")?.token ?? null;

function join(room: RoomData, name: string, t?: string) {
  return handle(room, null, { type: "join", name, ...(t ? { token: t } : {}) }, token);
}

function playingRoom(players = 2) {
  const room = createRoom("ABCDE", "coral-reef", 0);
  const tokens = Array.from({ length: players }, (_, i) => bound(join(room, `P${i}`))!);
  handle(room, tokens[0]!, { type: "start" }, token);
  return { room, tokens };
}

describe("room", () => {
  it("seats players in order and welcomes them with the log", () => {
    const room = createRoom("ABCDE", "neon-city", 0);
    const effects = join(room, "Léa");
    const welcome = replies(effects)[0] as Extract<ServerMessage, { type: "welcome" }>;
    expect(welcome.seat).toBe(0);
    expect(welcome.room).toMatchObject({ course: "neon-city", phase: "lobby", host: 0 });
    expect(welcome.log).toEqual([]);
    expect(replies(join(room, "Tom"))[0]).toMatchObject({ type: "welcome", seat: 1 });
  });

  it("caps the room at four players and refuses joins once started", () => {
    const room = createRoom("ABCDE", "coral-reef", 0);
    for (let i = 0; i < 4; i++) join(room, `P${i}`);
    expect(replies(join(room, "P5"))).toEqual([{ type: "error", code: "full" }]);
    const { room: started } = playingRoom();
    expect(replies(join(started, "Late"))).toEqual([{ type: "error", code: "started" }]);
  });

  it("lets only the host pick the course and start, with at least two players", () => {
    const room = createRoom("ABCDE", "coral-reef", 0);
    const host = bound(join(room, "Host"))!;
    expect(replies(handle(room, host, { type: "start" }, token))).toEqual([{ type: "error", code: "too-few" }]);
    const guest = bound(join(room, "Guest"))!;
    expect(replies(handle(room, guest, { type: "course", course: "neon-city" }, token))).toEqual([{ type: "error", code: "not-host" }]);
    handle(room, host, { type: "course", course: "neon-city" }, token);
    expect(room.course).toBe("neon-city");
    expect(replies(handle(room, host, { type: "course", course: "nope" }, token))).toEqual([{ type: "error", code: "invalid" }]);
    handle(room, host, { type: "start" }, token);
    expect(room.phase).toBe("playing");
  });

  it("orders valid shots in the log and rejects malformed ones", () => {
    const { room, tokens } = playingRoom();
    const effects = handle(room, tokens[1]!, { type: "shot", hole: 0, tick: 300, vx: 1, vz: 2 }, token);
    expect(effects).toContainEqual({ kind: "broadcast", message: { type: "entry", index: 0, entry: { type: "shot", seat: 1, hole: 0, tick: 300, vx: 1, vz: 2 } } });
    for (const bad of [
      { hole: 9, tick: 1, vx: 1, vz: 1 },
      { hole: 0, tick: -1, vx: 1, vz: 1 },
      { hole: 0, tick: 1, vx: 50, vz: 0 },
      { hole: 0, tick: 1, vx: 0, vz: 0 },
    ])
      expect(replies(handle(room, tokens[0]!, { type: "shot", ...bad }, token))).toEqual([{ type: "error", code: "invalid" }]);
    room.log.length = MAX_LOG;
    expect(replies(handle(room, tokens[0]!, { type: "shot", hole: 0, tick: 1, vx: 1, vz: 1 }, token))).toEqual([{ type: "error", code: "limit" }]);
  });

  it("frees the seat of a player who leaves the lobby and hands over the host role", () => {
    const room = createRoom("ABCDE", "coral-reef", 0);
    const a = bound(join(room, "A"))!;
    join(room, "B");
    expect(disconnect(room, a, 10)[0]).toEqual({ kind: "reseat" });
    expect(room.players.map((p) => [p.seat, p.name])).toEqual([[0, "B"]]);
  });

  it("restores a player who reconnects with their token during the match", () => {
    const { room, tokens } = playingRoom();
    disconnect(room, tokens[1]!, 1000);
    expect(room.players[1]!.connected).toBe(false);
    const back = join(room, "ignored", tokens[1]);
    expect(replies(back)[0]).toMatchObject({ type: "welcome", seat: 1, token: tokens[1] });
    expect(room.players[1]).toMatchObject({ connected: true, leftAt: null, name: "P1" });
  });

  it("logs a forfeit once a player has been gone too long", () => {
    const { room, tokens } = playingRoom(3);
    disconnect(room, tokens[2]!, 1000);
    expect(nextDeadline(room)).toBe(1000 + FORFEIT_AFTER_MS);
    expect(expire(room, 1000 + FORFEIT_AFTER_MS - 1).effects).toEqual([]);
    const { effects, dead } = expire(room, 1000 + FORFEIT_AFTER_MS);
    expect(dead).toBe(false);
    expect(room.log).toEqual([{ type: "forfeit", seat: 2 }]);
    expect(effects[0]).toMatchObject({ kind: "broadcast", message: { type: "entry", index: 0 } });
    expect(expire(room, 1000 + FORFEIT_AFTER_MS * 2).effects).toEqual([]);
  });

  it("dies when everyone is gone or the room is too old", () => {
    const { room, tokens } = playingRoom();
    for (const t of tokens) disconnect(room, t, 0);
    expect(expire(room, FORFEIT_AFTER_MS).dead).toBe(true);
    expect(expire(createRoom("ABCDE", "coral-reef", 0), ROOM_TTL_MS).dead).toBe(true);
  });

  it("parses only well-formed messages and sanitizes names", () => {
    expect(parseMessage("nope")).toBeNull();
    expect(parseMessage(JSON.stringify({ type: "shot", hole: 0.5, tick: 1, vx: 1, vz: 1 }))).toBeNull();
    expect(parseMessage(JSON.stringify({ type: "join", name: "x".repeat(600) }))).toBeNull();
    expect(parseMessage(JSON.stringify({ type: "start", extra: 1 }))).toEqual({ type: "start" });
    expect(cleanName("  Lé\u200ba\u0007  ", 0)).toBe("Léa");
    expect(cleanName("", 2)).toBe("Joueur 3");
    expect(cleanName("x".repeat(40), 0)).toHaveLength(16);
  });
});
