import { xpForResult } from "@nexus/game-sdk";
import type { RunOutcome } from "@nexus/shared-types";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppContext } from "../app";
import { toProfile } from "../auth/profile";
import { HttpError, parse } from "../http/errors";
import { findTrack, tickBudget } from "./tracks";

const startBody = z.object({ game: z.string().max(64), track: z.string().max(64) });
const params = z.object({ id: z.uuid() });
const golfProof = z.object({
  version: z.int(),
  course: z.string().max(64),
  reducedMotion: z.boolean(),
  shots: z.array(z.object({ tick: z.int().nonnegative(), vx: z.number(), vz: z.number() })).max(64),
});
const finishBody = z.object({ score: z.int().nonnegative(), proof: golfProof });

export function runRoutes(app: FastifyInstance, ctx: AppContext) {
  const { db, replay } = ctx;

  app.post("/runs", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (req, reply) => {
    const user = req.user;
    if (!user) throw new HttpError(401, "unauthenticated", "Connectez-vous pour jouer une partie classée.");
    const body = parse(startBody, req.body);
    if (!findTrack(body.game, body.track)) throw new HttpError(404, "unknown_track", "Parcours non classé.");
    const run = await db.run.create({ data: { userId: user.id, game: body.game, track: body.track } });
    return reply.code(201).send({ id: run.id });
  });

  app.post("/runs/:id/finish", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (req, reply) => {
    const user = req.user;
    if (!user) throw new HttpError(401, "unauthenticated", "Non connecté.");
    const { id } = parse(params, req.params);
    const body = parse(finishBody, req.body);

    const run = await db.run.findFirst({ where: { id, userId: user.id } });
    if (!run) throw new HttpError(404, "unknown_run", "Partie introuvable.");
    const track = findTrack(run.game, run.track);
    if (!track) throw new HttpError(404, "unknown_track", "Parcours non classé.");

    if (run.status === "VERIFIED") return outcomeOf(run, user, await bestScore(run.userId, run.game, run.track));
    if (run.status === "REJECTED") throw rejected(run.rejectReason ?? "rejected");

    const claim = await db.run.updateMany({ where: { id, status: "OPEN" }, data: { status: "VALIDATING" } });
    if (claim.count === 0) throw new HttpError(409, "run_busy", "Cette partie est déjà en cours de validation.");

    let verdict;
    try {
      verdict = await replay.verify({
        track: run.track,
        proof: body.proof,
        maxTicks: tickBudget(Date.now() - run.startedAt.getTime()),
        maxShots: track.maxShots,
      });
    } catch (err) {
      req.log.error({ err, runId: id }, "replay failed");
      await db.run.update({ where: { id }, data: { status: "OPEN" } });
      throw new HttpError(503, "replay_unavailable", "La validation est momentanément indisponible, réessayez.");
    }

    const proof = body.proof as object;
    if (!verdict.ok || verdict.strokes !== body.score) {
      const reason = verdict.ok ? "score-mismatch" : verdict.reason;
      req.log.warn({ runId: id, reason, claimed: body.score, replayed: verdict.ok ? verdict.strokes : null }, "run rejected");
      await db.run.update({
        where: { id },
        data: { status: "REJECTED", rejectReason: reason, claimedScore: body.score, proof, finishedAt: new Date() },
      });
      throw rejected(reason);
    }

    const score = verdict.strokes;
    const result = await db.$transaction(async (tx) => {
      const prev = await tx.run.aggregate({
        where: { userId: user.id, game: run.game, track: run.track, status: "VERIFIED" },
        _min: { score: true },
      });
      const previousBest = prev._min.score;
      const personalBest = previousBest === null || score < previousBest;
      const xpGained = xpForResult(personalBest);
      const updatedRun = await tx.run.update({
        where: { id },
        data: {
          status: "VERIFIED",
          score,
          claimedScore: body.score,
          ticks: verdict.ticks,
          proof,
          personalBest,
          xpGained,
          finishedAt: new Date(),
        },
      });
      const updatedUser = await tx.user.update({ where: { id: user.id }, data: { xp: { increment: xpGained } } });
      return { run: updatedRun, user: updatedUser, best: personalBest ? score : previousBest };
    });
    return reply.send(outcomeOf(result.run, result.user, result.best));
  });

  const bestScore = async (userId: string, game: string, track: string) =>
    (await db.run.aggregate({ where: { userId, game, track, status: "VERIFIED" }, _min: { score: true } }))._min.score;

  const outcomeOf = (
    run: { personalBest: boolean | null; xpGained: number | null },
    user: { id: string; displayName: string; xp: number },
    best: number | null,
  ): RunOutcome => ({
    status: "verified",
    personalBest: run.personalBest ?? false,
    bestScore: best,
    xpGained: run.xpGained ?? 0,
    profile: toProfile(user),
  });
}

const rejected = (reason: string) => new HttpError(422, "run_rejected", "La partie n'a pas pu être validée.", { reason });
