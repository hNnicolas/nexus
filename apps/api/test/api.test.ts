import { CORAL_REEF } from "@nexus/mini-golf-world/headless";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { botRound, createTestApp, CRON_SECRET, resetDb, sessionCookie, WEB_ORIGIN } from "./helpers";

let app: FastifyInstance;
let db: Awaited<ReturnType<typeof createTestApp>>["db"];

beforeAll(async () => {
  ({ app, db } = await createTestApp());
});
afterAll(async () => {
  await app.close();
  await db.$disconnect();
});
beforeEach(() => resetDb(db));

const json = { "content-type": "application/json", origin: WEB_ORIGIN };

async function register(name = "Ada", email = "ada@example.com") {
  const res = await app.inject({
    method: "POST",
    url: "/auth/register",
    headers: json,
    payload: { email, password: "correct horse battery", displayName: name },
  });
  expect(res.statusCode).toBe(201);
  return sessionCookie(res);
}

async function startRun(cookie: string, ageMs = 10 * 60_000, track = "tropical-island") {
  const res = await app.inject({
    method: "POST",
    url: "/runs",
    headers: { ...json, cookie },
    payload: { game: "mini-golf-world", track },
  });
  expect(res.statusCode).toBe(201);
  const { id } = res.json<{ id: string }>();
  await db.run.update({ where: { id }, data: { startedAt: new Date(Date.now() - ageMs) } });
  return id;
}

const finish = (cookie: string, id: string, body: unknown) =>
  app.inject({ method: "POST", url: `/runs/${id}/finish`, headers: { ...json, cookie }, payload: body as object });

describe("auth", () => {
  it("registers, reads the profile and logs out", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/auth/register",
      headers: json,
      payload: { email: "Ada@Example.com", password: "correct horse battery", displayName: "Ada" },
    });
    expect(res.statusCode).toBe(201);
    const set = res.cookies.find((c) => c.name === "nexus_session");
    expect(set).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });
    const cookie = sessionCookie(res);

    const me = await app.inject({ method: "GET", url: "/auth/me", headers: { cookie } });
    expect(me.json()).toEqual({ profile: expect.objectContaining({ displayName: "Ada", kind: "account", xp: 0, level: 1 }) });

    expect((await app.inject({ method: "POST", url: "/auth/logout", headers: { ...json, cookie } })).statusCode).toBe(204);
    expect((await app.inject({ method: "GET", url: "/auth/me", headers: { cookie } })).json()).toEqual({ profile: null });
  });

  it("rejects duplicates regardless of case", async () => {
    await register("Ada", "ada@example.com");
    const sameEmail = await app.inject({
      method: "POST",
      url: "/auth/register",
      headers: json,
      payload: { email: "ADA@example.com", password: "correct horse battery", displayName: "Other" },
    });
    expect(sameEmail.statusCode).toBe(409);
    expect(sameEmail.json().details).toHaveProperty("email");
    const sameName = await app.inject({
      method: "POST",
      url: "/auth/register",
      headers: json,
      payload: { email: "b@example.com", password: "correct horse battery", displayName: "ADA" },
    });
    expect(sameName.statusCode).toBe(409);
    expect(sameName.json().details).toHaveProperty("displayName");
  });

  it("logs in with the right password only, with one generic error", async () => {
    await register();
    const login = (email: string, password: string) =>
      app.inject({ method: "POST", url: "/auth/login", headers: json, payload: { email, password } });
    const wrong = await login("ada@example.com", "nope nope nope");
    const unknown = await login("nobody@example.com", "nope nope nope");
    expect(wrong.statusCode).toBe(401);
    expect(unknown.json().message).toBe(wrong.json().message);
    expect((await login("ADA@example.com", "correct horse battery")).statusCode).toBe(200);
  });

  it("refuses state changes from another origin", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/auth/login",
      headers: { ...json, origin: "https://evil.example" },
      payload: { email: "a@b.c", password: "x" },
    });
    expect(res.statusCode).toBe(403);
  });
});

describe("deployment", () => {
  it("accepts same-origin requests from any host it is served on", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/auth/login",
      headers: { "content-type": "application/json", host: "nexus-git-x.vercel.app", origin: "https://nexus-git-x.vercel.app" },
      payload: { email: "a@b.co", password: "whatever" },
    });
    expect(res.statusCode).toBe(401);
  });

  it("only runs the purge with the cron secret", async () => {
    expect((await app.inject({ method: "GET", url: "/internal/purge" })).statusCode).toBe(404);
    const res = await app.inject({ method: "GET", url: "/internal/purge", headers: { authorization: `Bearer ${CRON_SECRET}` } });
    expect(res.json()).toEqual({ runs: 0, sessions: 0, rateLimits: 0 });
  });
});

describe("ranked runs", () => {
  it("requires an account", async () => {
    const res = await app.inject({ method: "POST", url: "/runs", headers: json, payload: { game: "mini-golf-world", track: "tropical-island" } });
    expect(res.statusCode).toBe(401);
  });

  it("verifies a round by replay, awards XP once and ranks it", async () => {
    const cookie = await register();
    const { proof, score } = await botRound(5);
    const id = await startRun(cookie);

    const first = await finish(cookie, id, { score, proof });
    expect(first.statusCode).toBe(200);
    expect(first.json()).toMatchObject({ status: "verified", personalBest: true, bestScore: score, xpGained: 60, profile: { xp: 60 } });

    const retry = await finish(cookie, id, { score, proof });
    expect(retry.json()).toMatchObject({ status: "verified", xpGained: 60, profile: { xp: 60 } });

    const board = await app.inject({ method: "GET", url: "/leaderboards/mini-golf-world/tropical-island" });
    expect(board.json().entries).toEqual([{ rank: 1, displayName: "Ada", score, achievedAt: expect.any(String) }]);
  });

  it("validates each course against its own layout", async () => {
    const cookie = await register();
    const { proof, score } = await botRound(4, CORAL_REEF);
    const id = await startRun(cookie, undefined, "coral-reef");
    const res = await finish(cookie, id, { score, proof });
    expect(res.json()).toMatchObject({ status: "verified", bestScore: score });
    const board = await app.inject({ method: "GET", url: "/leaderboards/mini-golf-world/coral-reef" });
    expect(board.json().entries).toHaveLength(1);

    // Une preuve d'un parcours ne vaut rien sur un autre.
    const other = await startRun(cookie);
    expect((await finish(cookie, other, { score, proof })).statusCode).toBe(422);
  });

  it("rejects a claimed score that the replay does not reproduce", async () => {
    const cookie = await register();
    const { proof, score } = await botRound(6);
    const id = await startRun(cookie);
    const res = await finish(cookie, id, { score: score - 3, proof });
    expect(res.statusCode).toBe(422);
    expect(res.json().details).toEqual({ reason: "score-mismatch" });
    expect((await db.run.findUniqueOrThrow({ where: { id } })).status).toBe("REJECTED");
    expect((await app.inject({ method: "GET", url: "/auth/me", headers: { cookie } })).json().profile.xp).toBe(0);
  });

  it("rejects a round longer than the time elapsed since it was opened", async () => {
    const cookie = await register();
    const { proof, score } = await botRound(7);
    const id = await startRun(cookie, 1000);
    const res = await finish(cookie, id, { score, proof });
    expect(res.json().details).toEqual({ reason: "too-long" });
  });

  it("does not let a player finish someone else's run", async () => {
    const ada = await register("Ada", "ada@example.com");
    const bob = await register("Bob", "bob@example.com");
    const { proof, score } = await botRound(8);
    const id = await startRun(ada);
    expect((await finish(bob, id, { score, proof })).statusCode).toBe(404);
  });

  it("ranks the best round of each player, ties sharing a rank", async () => {
    const ada = await register("Ada", "ada@example.com");
    const bob = await register("Bob", "bob@example.com");
    const round = await botRound(9);
    await finish(ada, await startRun(ada), round);
    await finish(bob, await startRun(bob), round);
    const worse = await botRound(10);
    if (worse.score > round.score) await finish(ada, await startRun(ada), worse);

    const { entries } = (await app.inject({ method: "GET", url: "/leaderboards/mini-golf-world/tropical-island" })).json();
    expect(entries.map((e: { displayName: string; rank: number; score: number }) => [e.displayName, e.rank, e.score])).toEqual([
      ["Ada", 1, round.score],
      ["Bob", 1, round.score],
    ]);
  });
});

describe("rate limiting", () => {
  it("throttles repeated login attempts", async () => {
    const limited = await createTestApp({ rateLimit: true });
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      const res = await limited.app.inject({
        method: "POST",
        url: "/auth/login",
        headers: json,
        payload: { email: "x@example.com", password: "whatever" },
      });
      statuses.push(res.statusCode);
    }
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses[10]).toBe(429);
    await limited.app.close();
    await limited.db.$disconnect();
  });
});
