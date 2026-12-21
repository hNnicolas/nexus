import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.url(),
  PORT: z.coerce.number().int().positive().default(3401),
  HOST: z.string().default("127.0.0.1"),
  WEB_ORIGIN: z.url(),
  SESSION_TTL_DAYS: z.coerce.number().int().positive().default(30),
  /** Proxys dont l'en-tête X-Forwarded-For est cru : "true", "false", ou adresses/plages séparées par des virgules. */
  TRUST_PROXY: z
    .string()
    .default("loopback")
    .transform((v) => (v === "true" ? true : v === "false" ? false : v)),
});

export type Env = z.infer<typeof schema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    throw new Error(`Configuration invalide :\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}
