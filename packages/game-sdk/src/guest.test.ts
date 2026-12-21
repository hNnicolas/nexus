import { describe, expect, it } from "vitest";
import { createGuestSdk, levelForXp, xpForLevel, type KeyValueStore } from "./index";

function memoryStore(): KeyValueStore {
  const map = new Map<string, string>();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
}

describe("progression", () => {
  it("is monotonic and consistent", () => {
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(xpForLevel(2))).toBe(2);
    expect(levelForXp(xpForLevel(5) - 1)).toBe(4);
  });
});

describe("guest sdk", () => {
  it("keeps the lowest score when order is asc", async () => {
    const sdk = createGuestSdk(memoryStore());
    const base = { game: "mini-golf-world", track: "tropical", order: "asc" } as const;
    expect((await sdk.scores.submit({ ...base, score: 12 })).personalBest).toBe(true);
    expect((await sdk.scores.submit({ ...base, score: 14 })).personalBest).toBe(false);
    expect((await sdk.scores.submit({ ...base, score: 10 })).personalBest).toBe(true);
    expect(sdk.scores.best("mini-golf-world", "tropical")?.score).toBe(10);
  });

  it("grants a personal-best bonus and persists the profile", async () => {
    const store = memoryStore();
    const sdk = createGuestSdk(store);
    await sdk.scores.submit({ game: "mini-golf-world", track: "t", order: "asc", score: 9 });
    const first = await sdk.progression.reportResult({ game: "mini-golf-world", track: "t", order: "asc", score: 9 });
    expect(first.xpGained).toBe(60);
    await sdk.scores.submit({ game: "mini-golf-world", track: "t", order: "asc", score: 11 });
    const second = await sdk.progression.reportResult({ game: "mini-golf-world", track: "t", order: "asc", score: 11 });
    expect(second.xpGained).toBe(40);
    expect(createGuestSdk(store).player.current().xp).toBe(100);
  });

  it("survives corrupted storage", () => {
    const store = memoryStore();
    store.setItem("nexus.guest.profile", "{not json");
    expect(createGuestSdk(store).player.current().level).toBe(1);
  });
});

describe("guest runs", () => {
  it("are unranked and stored locally", async () => {
    const sdk = createGuestSdk(memoryStore());
    const ticket = await sdk.runs.start("mini-golf-world", "t");
    expect(ticket.id).toBeNull();
    const outcome = await sdk.runs.finish(ticket, { game: "mini-golf-world", track: "t", order: "asc", score: 9 }, {});
    expect(outcome).toMatchObject({ status: "local", personalBest: true, bestScore: 9, xpGained: 60 });
  });
});
