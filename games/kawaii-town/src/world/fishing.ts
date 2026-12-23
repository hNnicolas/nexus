export type FishId = "medaka" | "koi" | "goldKoi";
export type FishingPhase = "cast" | "wait" | "bite" | "reel";
export type FishingEvent = "landed" | "bite" | "hooked" | "early" | "escaped" | "caught" | "lost";

export const FISH_IDS: FishId[] = ["medaka", "koi", "goldKoi"];

/** Poids de tirage le jour et la nuit, et vivacité dans la jauge (fraction de jauge par seconde). */
const FISH: Record<FishId, { day: number; night: number; speed: number }> = {
  medaka: { day: 60, night: 45, speed: 0.3 },
  koi: { day: 34, night: 40, speed: 0.5 },
  goldKoi: { day: 6, night: 15, speed: 0.8 },
};

export const CAST_SECONDS = 0.8;
const BITE_WINDOW = 1.4;
const ZONE = 0.28;
const ASSIST_ZONE = 0.42;
const GAIN = 0.3;
const LOSS = 0.2;

export interface Fishing {
  phase: FishingPhase;
  /** Temps restant dans la phase (lancer, attente, touche). */
  t: number;
  fish: FishId;
  /** Positions dans la jauge, de 0 (bas) à 1 (haut) : poisson, centre de la zone du joueur, et sa vitesse. */
  fishPos: number;
  fishTarget: number;
  zone: number;
  zoneVel: number;
  /** Ferrage : 1 = poisson attrapé, 0 = poisson perdu. */
  progress: number;
  assist: boolean;
}

export type Rng = () => number;

export function pickFish(rng: Rng, night: boolean): FishId {
  const weights = FISH_IDS.map((id) => FISH[id][night ? "night" : "day"]);
  let r = rng() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < FISH_IDS.length; i++) if ((r -= weights[i]!) < 0) return FISH_IDS[i]!;
  return "medaka";
}

export function startFishing(rng: Rng, night: boolean, assist = false): Fishing {
  return { phase: "cast", t: CAST_SECONDS, fish: pickFish(rng, night), fishPos: 0.5, fishTarget: 0.5, zone: 0.3, zoneVel: 0, progress: 0.3, assist };
}

export const zoneSize = (f: Fishing) => (f.assist ? ASSIST_ZONE : ZONE);
export const fishInZone = (f: Fishing) => Math.abs(f.fishPos - f.zone) <= zoneSize(f) / 2;

/**
 * Fait avancer la partie de pêche. `press` : la touche vient d'être enfoncée ; `hold` : elle est maintenue.
 * Renvoie l'événement de l'instant ; après « caught », « lost », « escaped » ou « early », la partie est finie.
 */
export function stepFishing(f: Fishing, input: { press: boolean; hold: boolean }, dt: number, rng: Rng): FishingEvent | null {
  switch (f.phase) {
    case "cast":
      if ((f.t -= dt) > 0) return null;
      f.phase = "wait";
      f.t = 2.5 + rng() * 4.5;
      return "landed";
    case "wait":
      if (input.press) return "early";
      if ((f.t -= dt) > 0) return null;
      f.phase = "bite";
      f.t = BITE_WINDOW * (f.assist ? 1.7 : 1);
      return "bite";
    case "bite":
      if (input.press) {
        f.phase = "reel";
        return "hooked";
      }
      return (f.t -= dt) > 0 ? null : "escaped";
    case "reel": {
      const half = zoneSize(f) / 2;
      f.zoneVel += (input.hold ? 2.6 : -2.2) * dt;
      f.zone += f.zoneVel * dt;
      if (f.zone < half || f.zone > 1 - half) {
        f.zone = Math.max(half, Math.min(1 - half, f.zone));
        f.zoneVel *= -0.3;
      }
      if (Math.abs(f.fishTarget - f.fishPos) < 0.02 || rng() < dt * 0.6) f.fishTarget = 0.05 + rng() * 0.9;
      const step = FISH[f.fish].speed * (f.assist ? 0.6 : 1) * dt;
      f.fishPos += Math.max(-step, Math.min(step, f.fishTarget - f.fishPos));
      f.progress += (fishInZone(f) ? GAIN : -LOSS * (f.assist ? 0.6 : 1)) * dt;
      if (f.progress >= 1) return "caught";
      return f.progress <= 0 ? "lost" : null;
    }
  }
}
