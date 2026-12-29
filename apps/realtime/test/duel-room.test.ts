import { describe, expect, it } from "vitest";
import type { DuelServerMessage } from "@nexus/shared-types";
import { DUEL_LEAVE_MS, DUEL_TTL_MS, createDuel, disconnectDuelist, expireDuel, handleDuel, nextDuelDeadline, parseDuelMessage, type DuelData, type DuelEffect } from "../src/duel-room";

let n = 0;
const token = () => `d${++n}`;
const replies = (effects: DuelEffect[]) => effects.flatMap((e) => (e.kind === "reply" ? [e.message] : []));
const relayed = (effects: DuelEffect[]) => effects.flatMap((e) => (e.kind === "others" ? [e.message] : []));
const bound = (effects: DuelEffect[]) => effects.find((e) => e.kind === "bind")?.token ?? null;
const join = (room: DuelData, name: string, t?: string) => handleDuel(room, null, { type: "join", name, ...(t ? { token: t } : {}) }, token);

function readyRoom() {
  const room = createDuel("ABCDE", 0);
  const a = bound(join(room, "Léa"))!;
  const b = bound(join(room, "Tom"))!;
  handleDuel(room, a, { type: "pick", fighter: "tetsu" }, token);
  handleDuel(room, b, { type: "pick", fighter: "hana" }, token);
  return { room, a, b };
}

function fightingRoom() {
  const r = readyRoom();
  handleDuel(r.room, r.a, { type: "start" }, token);
  return r;
}

describe("duel room", () => {
  it("seats two players and refuses a third", () => {
    const room = createDuel("ABCDE", 0);
    expect(replies(join(room, "Léa"))[0]).toMatchObject({ type: "welcome", seat: 0 });
    expect(replies(join(room, "Tom"))[0]).toMatchObject({ type: "welcome", seat: 1 });
    expect(replies(join(room, "Max"))[0]).toEqual({ type: "error", code: "full" });
  });

  it("starts only when the host asks, with two fighters picked", () => {
    const room = createDuel("ABCDE", 0);
    const a = bound(join(room, "Léa"))!;
    const b = bound(join(room, "Tom"))!;
    handleDuel(room, a, { type: "pick", fighter: "tetsu" }, token);
    expect(replies(handleDuel(room, a, { type: "start" }, token))[0]).toEqual({ type: "error", code: "not-ready" });
    handleDuel(room, b, { type: "pick", fighter: "hana" }, token);
    expect(replies(handleDuel(room, b, { type: "start" }, token))[0]).toEqual({ type: "error", code: "not-host" });
    expect(replies(handleDuel(room, b, { type: "stage", stage: "temple" }, token))[0]).toEqual({ type: "error", code: "not-host" });
    handleDuel(room, a, { type: "stage", stage: "temple" }, token);
    handleDuel(room, a, { type: "start" }, token);
    expect(room).toMatchObject({ phase: "fighting", match: 1, stage: "temple" });
  });

  it("relays contiguous inputs to the other player only and keeps them for a reconnection", () => {
    const { room, a, b } = fightingRoom();
    const sent = handleDuel(room, a, { type: "input", match: 1, from: 0, masks: [0, 2] }, token);
    expect(relayed(sent)).toEqual([{ type: "input", seat: 0, match: 1, from: 0, masks: [0, 2] }]);
    expect(sent.some((e) => e.kind === "broadcast")).toBe(false);
    // Paquet en double, trou ou ancien combat : ignorés.
    expect(handleDuel(room, a, { type: "input", match: 1, from: 0, masks: [5] }, token)).toEqual([]);
    expect(handleDuel(room, a, { type: "input", match: 1, from: 5, masks: [5] }, token)).toEqual([]);
    expect(handleDuel(room, b, { type: "input", match: 0, from: 0, masks: [5] }, token)).toEqual([]);
    handleDuel(room, b, { type: "input", match: 1, from: 0, masks: [16] }, token);
    disconnectDuelist(room, a, 10);
    const back = replies(join(room, "Léa", a))[0] as Extract<DuelServerMessage, { type: "welcome" }>;
    expect(back).toMatchObject({ seat: 0, room: { phase: "fighting" }, inputs: [[0, 2], [16]] });
  });

  it("refuses newcomers during a fight and returns to the lobby for a rematch", () => {
    const { room, b } = fightingRoom();
    disconnectDuelist(room, b, 0);
    expect(replies(join(room, "Max"))[0]).toEqual({ type: "error", code: "started" });
    const a = room.players[0]!.token;
    handleDuel(room, a, { type: "lobby" }, token);
    expect(room).toMatchObject({ phase: "lobby", inputs: [[], []] });
  });

  it("removes a player gone too long, stops the fight and frees the seat", () => {
    const { room, b } = fightingRoom();
    disconnectDuelist(room, b, 1000);
    expect(nextDuelDeadline(room)).toBe(1000 + DUEL_LEAVE_MS);
    expect(expireDuel(room, 1000 + DUEL_LEAVE_MS - 1).effects).toEqual([]);
    const { dead } = expireDuel(room, 1000 + DUEL_LEAVE_MS);
    expect(dead).toBe(false);
    expect(room.phase).toBe("lobby");
    expect(room.players.map((p) => p.seat)).toEqual([0]);
    expect(replies(join(room, "Max"))[0]).toMatchObject({ type: "welcome", seat: 1 });
    expect(expireDuel(room, DUEL_TTL_MS + 1).dead).toBe(true);
  });

  it("parses only well-formed messages", () => {
    expect(parseDuelMessage('{"type":"input","match":1,"from":0,"masks":[1,1024,4095]}')).toEqual({ type: "input", match: 1, from: 0, masks: [1, 1024, 4095] });
    expect(parseDuelMessage('{"type":"input","match":1,"from":0,"masks":[4096]}')).toBeNull();
    expect(parseDuelMessage('{"type":"input","match":1,"from":-1,"masks":[1]}')).toBeNull();
    expect(parseDuelMessage('{"type":"input","match":1,"from":0,"masks":[]}')).toBeNull();
    expect(parseDuelMessage('{"type":"pick","fighter":"Tetsu!"}')).toBeNull();
    expect(parseDuelMessage('{"type":"stage","stage":"temple"}')).toEqual({ type: "stage", stage: "temple" });
    expect(parseDuelMessage("nope")).toBeNull();
  });
});
