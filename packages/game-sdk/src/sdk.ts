import type { GameSlug, PersonalBest, PlayerProfile, RunOutcome, RunTicket, ScoreSubmission } from "@nexus/shared-types";

export const SDK_VERSION = "0.2.0";

export interface PlayerService {
  current(): PlayerProfile;
}

export interface ProgressionService {
  /**
   * Hors mode invité, l'XP est calculée par le serveur à partir d'une partie validée :
   * un jeu ne peut que déclarer un résultat, jamais s'attribuer de l'XP.
   */
  reportResult(result: ScoreSubmission): Promise<{ xpGained: number; profile: PlayerProfile }>;
}

export interface ScoreService {
  submit(result: ScoreSubmission): Promise<{ personalBest: boolean; best: PersonalBest }>;
  best(game: GameSlug, track: string): PersonalBest | null;
}

/**
 * Cycle d'une partie classable. Le jeu ouvre la partie au départ et la clôt avec sa preuve
 * (données de rejeu propres au jeu) : en ligne, seul le score recalculé par le serveur fait foi.
 */
export interface RunService {
  start(game: GameSlug, track: string): Promise<RunTicket>;
  finish(ticket: RunTicket, result: ScoreSubmission, proof: unknown): Promise<RunOutcome>;
}

export type AnalyticsEvent =
  | { type: "game_started"; game: GameSlug; track: string }
  | { type: "game_finished"; game: GameSlug; track: string; durationMs: number };

export interface AnalyticsService {
  track(event: AnalyticsEvent): void;
}

export interface NexusGameSDK {
  readonly version: string;
  readonly mode: "guest" | "online";
  player: PlayerService;
  progression: ProgressionService;
  scores: ScoreService;
  runs: RunService;
  analytics: AnalyticsService;
}
