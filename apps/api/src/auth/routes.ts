import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import { Prisma } from "../generated/prisma/client";
import { HttpError, parse } from "../http/errors";
import type { AppContext } from "../app";
import { hashPassword, verifyPassword } from "./password";
import { toProfile } from "./profile";
import { SESSION_COOKIE, createSession, revokeSession } from "./sessions";

const email = z.email("Adresse e-mail invalide.").max(254).transform((v) => v.trim().toLowerCase());
const password = z.string().min(10, "10 caractères minimum.").max(128);
const displayName = z
  .string()
  .trim()
  .min(3, "3 caractères minimum.")
  .max(24, "24 caractères maximum.")
  .regex(/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u, "Lettres, chiffres, espaces, - et _ uniquement.");

const registerBody = z.object({ email, password, displayName });
const loginBody = z.object({ email, password: z.string().min(1).max(128) });

export function authRoutes(app: FastifyInstance, ctx: AppContext) {
  const { db, env } = ctx;

  const setSessionCookie = (reply: FastifyReply, token: string, expiresAt: Date) =>
    reply.setCookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: env.NODE_ENV === "production",
      path: "/",
      expires: expiresAt,
    });

  app.post("/auth/register", { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } }, async (req, reply) => {
    const body = parse(registerBody, req.body);
    try {
      const user = await db.user.create({
        data: {
          email: body.email,
          displayName: body.displayName,
          displayKey: body.displayName.toLowerCase(),
          passwordHash: await hashPassword(body.password),
        },
      });
      const session = await createSession(db, user.id, env.SESSION_TTL_DAYS);
      setSessionCookie(reply, session.token, session.expiresAt);
      return reply.code(201).send({ profile: toProfile(user) });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        const target = JSON.stringify(err.meta ?? {});
        const field = target.includes("email") ? "email" : "displayName";
        const message = field === "email" ? "Un compte existe déjà avec cette adresse." : "Ce pseudo est déjà pris.";
        throw new HttpError(409, "taken", message, { [field]: [message] });
      }
      throw err;
    }
  });

  app.post("/auth/login", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (req, reply) => {
    const body = parse(loginBody, req.body);
    const user = await db.user.findUnique({ where: { email: body.email } });
    if (!(await verifyPassword(user?.passwordHash ?? null, body.password)) || !user) {
      throw new HttpError(401, "invalid_credentials", "Adresse e-mail ou mot de passe incorrect.");
    }
    const session = await createSession(db, user.id, env.SESSION_TTL_DAYS);
    setSessionCookie(reply, session.token, session.expiresAt);
    return { profile: toProfile(user) };
  });

  app.post("/auth/logout", async (req, reply) => {
    await revokeSession(db, req.cookies[SESSION_COOKIE]);
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return reply.code(204).send();
  });

  // Un invité n'est pas une erreur : 200 avec un profil nul, pas de 401 journalisé par le navigateur.
  app.get("/auth/me", async (req, reply) => {
    reply.header("cache-control", "private, no-store");
    return { profile: req.user ? toProfile(req.user) : null };
  });
}
