import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { purgeStaleRuns } from "../src/runs/purge";
import { botRound, createTestApp, resetDb, sessionCookie, WEB_ORIGIN } from "./helpers";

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
const password = "correct horse battery";

async function playerWithRound() {
  const res = await app.inject({
    method: "POST",
    url: "/auth/register",
    headers: json,
    payload: { email: "ada@example.com", password, displayName: "Ada" },
  });
  const cookie = sessionCookie(res);
  const { id } = (
    await app.inject({ method: "POST", url: "/runs", headers: { ...json, cookie }, payload: { game: "mini-golf-world", track: "tropical-island" } })
  ).json<{ id: string }>();
  await db.run.update({ where: { id }, data: { startedAt: new Date(Date.now() - 600_000) } });
  const round = await botRound(12);
  await app.inject({ method: "POST", url: `/runs/${id}/finish`, headers: { ...json, cookie }, payload: round });
  return { cookie, score: round.score };
}

async function login(email = "ada@example.com", pass = password) {
  const res = await app.inject({ method: "POST", url: "/auth/login", headers: json, payload: { email, password: pass } });
  return res.statusCode === 200 ? sessionCookie(res) : null;
}

const me = async (cookie: string) => (await app.inject({ method: "GET", url: "/auth/me", headers: { cookie } })).json().profile;

describe("account settings", () => {
  it("renames the player, refusing a pseudo taken in another case", async () => {
    const { cookie } = await playerWithRound();
    await app.inject({ method: "POST", url: "/auth/register", headers: json, payload: { email: "bob@example.com", password, displayName: "Bob" } });

    const taken = await app.inject({ method: "PATCH", url: "/me", headers: { ...json, cookie }, payload: { displayName: "BOB" } });
    expect(taken.statusCode).toBe(409);
    expect(taken.json().details).toHaveProperty("displayName");

    const ok = await app.inject({ method: "PATCH", url: "/me", headers: { ...json, cookie }, payload: { displayName: "  Ada Lovelace " } });
    expect(ok.json().profile.displayName).toBe("Ada Lovelace");
    const board = (await app.inject({ method: "GET", url: "/leaderboards/mini-golf-world/tropical-island" })).json();
    expect(board.entries[0].displayName).toBe("Ada Lovelace");
  });

  it("changes the password and closes every other session", async () => {
    const { cookie } = await playerWithRound();
    const other = (await login())!;
    const wrong = await app.inject({
      method: "POST",
      url: "/me/password",
      headers: { ...json, cookie },
      payload: { currentPassword: "nope", newPassword: "a brand new passphrase" },
    });
    expect(wrong.statusCode).toBe(403);
    expect(wrong.json().details).toHaveProperty("currentPassword");

    const ok = await app.inject({
      method: "POST",
      url: "/me/password",
      headers: { ...json, cookie },
      payload: { currentPassword: password, newPassword: "a brand new passphrase" },
    });
    expect(ok.statusCode).toBe(204);
    expect(await me(cookie)).toMatchObject({ displayName: "Ada" });
    expect(await me(other)).toBeNull();
    expect(await login()).toBeNull();
    expect(await login("ada@example.com", "a brand new passphrase")).not.toBeNull();
  });

  it("signs out other devices only", async () => {
    const { cookie } = await playerWithRound();
    const a = (await login())!;
    const b = (await login())!;
    const res = await app.inject({ method: "POST", url: "/me/sessions/revoke-others", headers: { ...json, cookie } });
    expect(res.json()).toEqual({ revoked: 2 });
    expect(await me(cookie)).not.toBeNull();
    expect(await me(a)).toBeNull();
    expect(await me(b)).toBeNull();
  });
});

describe("account", () => {
  it("lists finished runs, newest first, and hides open ones", async () => {
    const { cookie, score } = await playerWithRound();
    await app.inject({ method: "POST", url: "/runs", headers: { ...json, cookie }, payload: { game: "mini-golf-world", track: "tropical-island" } });
    const { runs } = (await app.inject({ method: "GET", url: "/me/runs", headers: { cookie } })).json();
    expect(runs).toEqual([expect.objectContaining({ status: "verified", score, personalBest: true, xpGained: 60 })]);
    expect((await app.inject({ method: "GET", url: "/me/runs" })).statusCode).toBe(401);
  });

  it("exports the player's data without secrets", async () => {
    const { cookie } = await playerWithRound();
    const res = await app.inject({ method: "GET", url: "/me/export", headers: { cookie } });
    expect(res.headers["content-disposition"]).toContain("attachment");
    const data = res.json();
    expect(data.account).toMatchObject({ email: "ada@example.com", displayName: "Ada", xp: 60 });
    expect(data.runs).toHaveLength(1);
    expect(data.runs[0].proof.shots.length).toBeGreaterThan(0);
    expect(res.body).not.toMatch(/passwordHash|password_hash|tokenHash|argon2/);
  });

  it("deletes the account and everything attached, only with the right password", async () => {
    const { cookie } = await playerWithRound();
    const wrong = await app.inject({ method: "DELETE", url: "/me", headers: { ...json, cookie }, payload: { password: "nope" } });
    expect(wrong.statusCode).toBe(403);
    const ok = await app.inject({ method: "DELETE", url: "/me", headers: { ...json, cookie }, payload: { password } });
    expect(ok.statusCode).toBe(204);
    expect(await db.user.count()).toBe(0);
    expect(await db.session.count()).toBe(0);
    expect(await db.run.count()).toBe(0);
    expect((await app.inject({ method: "GET", url: "/auth/me", headers: { cookie } })).json()).toEqual({ profile: null });
    const board = (await app.inject({ method: "GET", url: "/leaderboards/mini-golf-world/tropical-island" })).json();
    expect(board.entries).toEqual([]);
  });

  it("purges runs abandoned for more than a day, never finished ones", async () => {
    const { cookie } = await playerWithRound();
    const open = await app.inject({ method: "POST", url: "/runs", headers: { ...json, cookie }, payload: { game: "mini-golf-world", track: "tropical-island" } });
    const old = new Date(Date.now() - 2 * 86_400_000);
    await db.run.updateMany({ data: { startedAt: old } });
    expect(await purgeStaleRuns(db)).toBe(1);
    expect(await db.run.findUnique({ where: { id: open.json().id } })).toBeNull();
    expect(await db.run.count({ where: { status: "VERIFIED" } })).toBe(1);
  });
});
