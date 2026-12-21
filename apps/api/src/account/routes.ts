import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppContext } from "../app";
import { verifyPassword } from "../auth/password";
import { requireUser } from "../auth/require-user";
import { SESSION_COOKIE } from "../auth/sessions";
import { HttpError, parse } from "../http/errors";

const historyQuery = z.object({ limit: z.coerce.number().int().min(1).max(50).default(20) });
const deleteBody = z.object({ password: z.string().min(1).max(128) });

export function accountRoutes(app: FastifyInstance, { db }: AppContext) {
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
    if (!(await verifyPassword(user.passwordHash, password))) {
      throw new HttpError(403, "wrong_password", "Mot de passe incorrect.", { password: ["Mot de passe incorrect."] });
    }
    await db.user.delete({ where: { id: user.id } });
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return reply.code(204).send();
  });
}
