import type { PlayerProfile, RunOutcome } from "@nexus/shared-types";
import { SDK_VERSION, type AnalyticsEvent, type NexusGameSDK } from "./sdk";

export interface OnlineSdkOptions {
  profile: PlayerProfile;
  /** Préfixe de l'API, même origine que la page (cookie de session HTTP-only). */
  apiBase: string;
  fetch?: typeof fetch;
  onEvent?: (event: AnalyticsEvent) => void;
  onProfile?: (profile: PlayerProfile) => void;
}

/**
 * SDK d'un joueur connecté : la partie est ouverte côté serveur, puis rejouée à partir de sa preuve.
 * Le client ne transmet jamais d'XP ni de score à croire sur parole.
 */
export function createOnlineSdk(options: OnlineSdkOptions): NexusGameSDK {
  const http = options.fetch ?? globalThis.fetch.bind(globalThis);
  let profile = options.profile;

  const post = (path: string, body: unknown) =>
    http(`${options.apiBase}${path}`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

  const unavailable = (): RunOutcome => ({ status: "unavailable", personalBest: false, bestScore: null, xpGained: 0, profile });

  return {
    version: SDK_VERSION,
    mode: "online",
    player: { current: () => profile },
    scores: {
      submit: () => Promise.reject(new Error("En ligne, un score passe par runs.finish avec sa preuve.")),
      best: () => null,
    },
    progression: {
      reportResult: () => Promise.reject(new Error("En ligne, l'XP est attribuée par le serveur.")),
    },
    runs: {
      async start(game, track) {
        try {
          const res = await post("/runs", { game, track });
          if (!res.ok) return { id: null };
          const { id } = (await res.json()) as { id: string };
          return { id };
        } catch {
          return { id: null };
        }
      },
      async finish(ticket, result, proof) {
        if (!ticket.id) return unavailable();
        try {
          const res = await post(`/runs/${encodeURIComponent(ticket.id)}/finish`, { score: result.score, proof });
          if (res.status === 422) return { ...unavailable(), status: "rejected" };
          if (!res.ok) return unavailable();
          const outcome = (await res.json()) as RunOutcome;
          profile = outcome.profile;
          options.onProfile?.(profile);
          return outcome;
        } catch {
          return unavailable();
        }
      },
    },
    analytics: { track: options.onEvent ?? (() => {}) },
  };
}
