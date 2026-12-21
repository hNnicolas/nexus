import type { FastifyRequest } from "fastify";
import { HttpError } from "../http/errors";

export function requireUser(user: FastifyRequest["user"], message = "Non connecté.") {
  if (!user) throw new HttpError(401, "unauthenticated", message);
  return user;
}
