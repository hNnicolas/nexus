import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppContext } from "../app";
import { verifyPassword } from "../auth/password";
import { toProfile } from "../auth/profile";
import { requireUser } from "../auth/require-user";
import { DISPLAY_NAME_TAKEN, displayNameSchema, passwordSchema } from "../auth/schemas";
import { Prisma } from "../generated/prisma/client";
import { hashPassword } from "../auth/password";
import { SESSION_COOKIE } from "../auth/sessions";
import { HttpError, parse } from "../http/errors";

const historyQuery = z.object({ limit: z.coerce.number().int().min(1).max(50).default(20) });
const deleteBody = z.object({ password: z.string().min(1).max(128) });
const profileBody = z.object({ displayName: displayNameSchema });
const passwordBody = z.object({ currentPassword: z.string().min(1).max(128), newPassword: passwordSchema });

export function accountRoutes(app: FastifyInstance, { db }: AppContext) {
  const wrongPassword = (field: string) =>
    new HttpError(403, "wrong_password", "Mot de passe incorrect.", { [field]: ["Mot de passe incorrect."] });

  app.patch("/me", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (req) => {
    const user = requireUser(req.user);
    const { displayName } = parse(profileBody, req.body);
    try {
      const updated = await db.user.update({
        where: { id: user.id },
        data: { displayName, displayKey: displayName.toLowerCase() },
      });
      return { profile: toProfile(updated) };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        throw new HttpError(409, "taken", DISPLAY_NAME_TAKEN, { displayName: [DISPLAY_NAME_TAKEN] });
      }
      throw err;
    }
  });

  // Changer de mot de passe ferme toutes les autres sessions : un appareil compromis perd l'accès.
  app.post("/me/password", { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } }, async (req, reply) => {
    const user = requireUser(req.user);
    const body = parse(passwordBody, req.body);
    if (!(await verifyPassword(user.passwordHash, body.currentPassword))) throw wrongPassword("currentPassword");
    const passwordHash = await hashPassword(body.newPassword);
    await db.$transaction([
      db.user.update({ where: { id: user.id }, data: { passwordHash } }),
      db.session.deleteMany({ where: { userId: user.id, NOT: { id: req.sessionId ?? "" } } }),
    ]);
    return reply.code(204).send();
  });

  app.post("/me/sessions/revoke-others", async (req) => {
    const user = requireUser(req.user);
    const { count } = await db.session.deleteMany({ where: { userId: user.id, NOT: { id: req.sessionId ?? "" } } });
    return { revoked: count };
  });

  app.get("/me/runs", async (req, reply) => {
    const user = requireUser(req.user);
    const { limit } = parse(historyQuery, req.query);
    const runs = await db.run.findMany({
      where: { userId: user.id, status: { in: ["VERIFIED", "REJECTED"] } },
      orderBy: { finishedAt: "desc" },
      take: limit,
      select: { id: true, game: true, track: true, status: true, score: true, personalBest: true, xpGained: true, finishedAt: true },
    });
    reply.header("cache-control", "private, no-store");
    return {
      runs: runs.map((r) => ({
        ...r,
        status: r.status === "VERIFIED" ? "verified" : "rejected",
        finishedAt: r.finishedAt?.toISOString() ?? null,
      })),
    };
  });

  // Droit d'accès et à la portabilité : tout ce que la base contient sur le joueur, hachés exceptés.
  app.get("/me/export", async (req, reply) => {
    const user = requireUser(req.user);
    const [sessions, runs] = await Promise.all([
      db.session.findMany({ where: { userId: user.id }, select: { createdAt: true, expiresAt: true } }),
      db.run.findMany({ where: { userId: user.id }, orderBy: { startedAt: "asc" } }),
    ]);
    reply
      .header("cache-control", "private, no-store")
      .header("content-disposition", 'attachment; filename="nexus-mes-donnees.json"');
    return {
      exportedAt: new Date().toISOString(),
      account: { email: user.email, displayName: user.displayName, xp: user.xp, createdAt: user.createdAt },
      sessions,
      runs: runs.map(({ userId: _userId, ...run }) => run),
    };
  });

  // Droit à l'effacement : le compte, ses sessions et ses parties disparaissent (suppression en cascade).
  app.delete("/me", { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } }, async (req, reply) => {
    const user = requireUser(req.user);
    const { password } = parse(deleteBody, req.body);
    if (!(await verifyPassword(user.passwordHash, password))) throw wrongPassword("password");
    await db.user.delete({ where: { id: user.id } });
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return reply.code(204).send();
  });
}
