import { Piscina } from "piscina";
import type { ReplayService } from "./replay";

const REPLAY_TIMEOUT_MS = 10_000;

/**
 * Un rejeu coûte jusqu'à ~1 s de CPU : il tourne hors de la boucle d'événements,
 * dans un pool borné. La file d'attente limitée renvoie une erreur plutôt que d'accumuler.
 */
export function createReplayPool(): ReplayService {
  const ext = import.meta.url.endsWith(".ts") ? "ts" : "js";
  const pool = new Piscina({
    filename: new URL(`./replay-worker.${ext}`, import.meta.url).href,
    minThreads: 1,
    maxThreads: 2,
    maxQueue: 32,
    idleTimeout: 60_000,
  });
  return {
    verify: (job) => pool.run(job, { signal: AbortSignal.timeout(REPLAY_TIMEOUT_MS) }),
    close: () => pool.destroy(),
  };
}
