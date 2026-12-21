import { TROPICAL_ISLAND, loadRapier, replayRound, type ReplayVerdict, type RoundProof } from "@nexus/mini-golf-world/headless";

export interface ReplayJob {
  track: string;
  proof: RoundProof;
  maxTicks: number;
  maxShots: number;
}

const COURSES = new Map([[TROPICAL_ISLAND.id, TROPICAL_ISLAND]]);

export async function runReplay(job: ReplayJob): Promise<ReplayVerdict> {
  const course = COURSES.get(job.track);
  if (!course) return { ok: false, reason: "course" };
  const R = await loadRapier();
  return replayRound(R, course, job.proof, { maxTicks: job.maxTicks, maxShots: job.maxShots });
}

export interface ReplayService {
  verify(job: ReplayJob): Promise<ReplayVerdict>;
  close(): Promise<void>;
}

/** Exécution dans le thread courant : tests, outils. */
export const inlineReplay: ReplayService = { verify: runReplay, close: async () => {} };
