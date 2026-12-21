import { z } from "zod";

const DEV_SECRET = "dev-only-rate-limit-secret-change-me-in-production";

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    DATABASE_URL: z.url(),
    PORT: z.coerce.number().int().positive().default(3401),
    HOST: z.string().default("127.0.0.1"),
    /** Origines supplémentaires autorisées (séparées par des virgules) ; la même origine que la requête l'est toujours. */
    WEB_ORIGIN: z
      .string()
      .default("")
      .transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean)),
    SESSION_TTL_DAYS: z.coerce.number().int().positive().default(30),
    /** Proxys dont l'en-tête X-Forwarded-For est cru : "true", "false", ou adresses/plages séparées par des virgules. */
    TRUST_PROXY: z
      .string()
      .default("loopback")
      .transform((v) => (v === "true" ? true : v === "false" ? false : v)),
    /** Clé HMAC des compteurs de rate limit : les IP ne sont jamais stockées en clair. */
    RATE_LIMIT_SECRET: z.string().min(32).default(DEV_SECRET),
    /** Protège la route de purge appelée par le cron ; route désactivée sans secret. */
    CRON_SECRET: z.string().min(16).optional(),
  })
  .refine((e) => e.NODE_ENV !== "production" || e.RATE_LIMIT_SECRET !== DEV_SECRET, {
    message: "RATE_LIMIT_SECRET est obligatoire en production.",
    path: ["RATE_LIMIT_SECRET"],
  });

export type Env = z.infer<typeof schema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    throw new Error(`Configuration invalide :\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}
