import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyServerOptions } from "fastify";
import { accountRoutes } from "./account/routes";
import { authRoutes } from "./auth/routes";
import { SESSION_COOKIE, resolveSession } from "./auth/sessions";
import type { Db } from "./db";
import type { Env } from "./env";
import type { User } from "./generated/prisma/client";
import { HttpError } from "./http/errors";
import { createPgRateLimitStore } from "./http/rate-limit-store";
import { leaderboardRoutes } from "./leaderboards/routes";
import type { ReplayService } from "./runs/replay";
import { purgeExpired } from "./runs/purge";
import { runRoutes } from "./runs/routes";

declare module "fastify" {
  interface FastifyRequest {
    user: User | null;
    sessionId: string | null;
  }
}

export interface AppContext {
  db: Db;
  env: Env;
  replay: ReplayService;
  /** Désactivable uniquement pour les tests qui enchaînent les inscriptions. */
  rateLimit?: boolean;
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export async function buildApp(ctx: AppContext, options: FastifyServerOptions = {}) {
  const app = Fastify({
    bodyLimit: 64 * 1024,
    logger: {
      level: ctx.env.NODE_ENV === "test" ? "silent" : "info",
      // Aucune adresse IP dans les journaux : le rate limit n'en garde qu'un HMAC, une minute.
      serializers: { req: (req: { method: string; url: string }) => ({ method: req.method, url: req.url }) },
    },
    // Le site relaie l'API : l'IP du joueur arrive par X-Forwarded-For, crue seulement depuis un proxy connu.
    trustProxy: ctx.env.TRUST_PROXY,
    ...options,
  });

  const parseJson = app.getDefaultJsonParser("error", "error");
  app.removeContentTypeParser("application/json");
  app.addContentTypeParser("application/json", { parseAs: "string" }, (req, body, done) =>
    body === "" ? done(null, undefined) : parseJson(req, body.toString(), done),
  );

  await app.register(cookie);
  await app.register(rateLimit, {
    global: false,
    ...(ctx.rateLimit === false
      ? { allowList: () => true }
      : { store: createPgRateLimitStore(ctx.db, ctx.env.RATE_LIMIT_SECRET) as never }),
  });
  app.decorateRequest("user", null);
  app.decorateRequest("sessionId", null);

  app.addHook("onRequest", async (req) => {
    // SameSite=Lax couvre déjà les POST intersites ; l'origine est vérifiée en plus quand le navigateur la fournit.
    const origin = req.headers.origin;
    if (!SAFE_METHODS.has(req.method) && origin && !isAllowedOrigin(origin, req.host, ctx.env.WEB_ORIGIN)) {
      throw new HttpError(403, "bad_origin", "Origine non autorisée.");
    }
    const session = await resolveSession(ctx.db, req.cookies[SESSION_COOKIE]);
    req.user = session?.user ?? null;
    req.sessionId = session?.id ?? null;
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof HttpError) {
      return reply.code(err.status).send({ error: err.code, message: err.message, details: err.details });
    }
    const { statusCode, message } = err as { statusCode?: number; message?: string };
    const status = statusCode ?? 500;
    if (status >= 500) req.log.error(err);
    return reply
      .code(status)
      .send({ error: status === 429 ? "rate_limited" : "error", message: status >= 500 ? "Erreur interne." : (message ?? "Erreur.") });
  });

  app.get("/health", async () => {
    await ctx.db.$queryRaw`SELECT 1`;
    return { ok: true };
  });

  // Appelée par le cron de l'hébergeur (Vercel envoie `Authorization: Bearer <CRON_SECRET>`).
  app.get("/internal/purge", async (req) => {
    const secret = ctx.env.CRON_SECRET;
    if (!secret || req.headers.authorization !== `Bearer ${secret}`) throw new HttpError(404, "not_found", "Introuvable.");
    return purgeExpired(ctx.db);
  });

  authRoutes(app, ctx);
  accountRoutes(app, ctx);
  runRoutes(app, ctx);
  leaderboardRoutes(app, ctx);
  return app;
}

function isAllowedOrigin(origin: string, host: string, extra: readonly string[]): boolean {
  if (extra.includes(origin)) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
