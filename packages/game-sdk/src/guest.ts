import type { GameSlug, PersonalBest, PlayerProfile, ScoreSubmission } from "@nexus/shared-types";
import { levelForXp, xpForResult } from "./progression";
import { SDK_VERSION, type AnalyticsEvent, type NexusGameSDK } from "./sdk";

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const PROFILE_KEY = "nexus.guest.profile";
const BESTS_KEY = "nexus.guest.bests";

function read<T>(store: KeyValueStore, key: string, fallback: T): T {
  try {
    const raw = store.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function isBetter(order: ScoreSubmission["order"], next: number, prev: number): boolean {
  return order === "asc" ? next < prev : next > prev;
}

/**
 * SDK hors ligne : profil, records et XP restent dans le navigateur du joueur.
 * Rien n'est validé par un serveur, ces données ne doivent jamais alimenter un classement public.
 */
export function createGuestSdk(
  store: KeyValueStore,
  onEvent: (event: AnalyticsEvent) => void = () => {},
): NexusGameSDK {
  const loadProfile = (): PlayerProfile =>
    read<PlayerProfile>(store, PROFILE_KEY, {
      id: "guest",
      displayName: "Invité",
      kind: "guest",
      xp: 0,
      level: 1,
    });

  const bests = () => read<Record<string, PersonalBest>>(store, BESTS_KEY, {});
  const bestKey = (game: GameSlug, track: string) => `${game}/${track}`;

  let lastSubmitWasBest = false;

  const sdk: NexusGameSDK = {
    version: SDK_VERSION,
    mode: "guest",
    player: { current: loadProfile },
    scores: {
      best: (game, track) => bests()[bestKey(game, track)] ?? null,
      async submit(result) {
        const all = bests();
        const key = bestKey(result.game, result.track);
        const prev = all[key];
        const personalBest = !prev || isBetter(result.order, result.score, prev.score);
        if (personalBest) {
          all[key] = {
            game: result.game,
            track: result.track,
            score: result.score,
            achievedAt: new Date().toISOString(),
          };
          store.setItem(BESTS_KEY, JSON.stringify(all));
        }
        lastSubmitWasBest = personalBest;
        return { personalBest, best: all[key] ?? (prev as PersonalBest) };
      },
    },
    progression: {
      async reportResult() {
        const profile = loadProfile();
        const xpGained = xpForResult(lastSubmitWasBest);
        const xp = profile.xp + xpGained;
        const next: PlayerProfile = { ...profile, xp, level: levelForXp(xp) };
        store.setItem(PROFILE_KEY, JSON.stringify(next));
        return { xpGained, profile: next };
      },
    },
    runs: {
      start: async () => ({ id: null }),
      async finish(_ticket, result) {
        const { personalBest, best } = await sdk.scores.submit(result);
        const { xpGained, profile } = await sdk.progression.reportResult(result);
        return { status: "local", personalBest, bestScore: best.score, xpGained, profile };
      },
    },
    analytics: { track: onEvent },
  };
  return sdk;
}
