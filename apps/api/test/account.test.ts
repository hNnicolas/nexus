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
