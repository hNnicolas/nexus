import { STEER_STEPS, type KartInput, type Race } from "./race";
import { indexAt, pointAt } from "./track";

export interface AiProfile {
  /** Accélération latérale tolérée en virage (m/s²) : plus elle est haute, plus le pilote est rapide. */
  grip: number;
  /** Trajectoire préférée, en mètres à droite de la ligne médiane. */
  lane: number;
  /** Gain de braquage. */
  aggression: number;
}

export const AI_PROFILES: readonly AiProfile[] = [
  { grip: 17, lane: -1.5, aggression: 1.1 },
  { grip: 15.5, lane: 2, aggression: 1 },
  { grip: 14, lane: 0, aggression: 0.95 },
  { grip: 16, lane: 1, aggression: 1.05 },
  { grip: 14.5, lane: -2.5, aggression: 0.9 },
];

/** Pilote déterministe : vise un point devant lui sur sa trajectoire et freine avant les courbes serrées. */
export function aiInput(race: Race, kart: number, profile: AiProfile): KartInput {
  const k = race.karts[kart]!;
  const track = race.track;
  const speed = Math.max(0, k.speed);
  const look = 7 + speed * 0.55;
  const target = pointAt(track, k.s + look);
  const tx = target.x + -target.tz * profile.lane - k.x;
  const tz = target.z + target.tx * profile.lane - k.z;
  const d = Math.sqrt(tx * tx + tz * tz) || 1;
  // Composante à droite de la direction voulue : (−fz, fx) · cible.
  const side = (tx * -k.fz + tz * k.fx) / d;
  const ahead = (tx * k.fx + tz * k.fz) / d;
  let steer = Math.round(side * STEER_STEPS * 2.2 * profile.aggression);
  if (ahead < 0) steer = side >= 0 ? STEER_STEPS : -STEER_STEPS;
  steer = Math.max(-STEER_STEPS, Math.min(STEER_STEPS, steer));

  let kmax = 0;
  const from = indexAt(track, k.s + 2);
  const span = Math.ceil(10 + speed * 1.6);
  for (let i = 0; i < span; i++) kmax = Math.max(kmax, track.curvature[(from + i) % track.count]!);
  const target2 = kmax > 1e-4 ? Math.sqrt(profile.grip / kmax) : 1e9;
  const throttle: KartInput["throttle"] = speed < target2 ? 1 : speed > target2 + 2.5 ? -1 : 0;
  return { throttle, steer, drift: false, item: wantsItem(race, kart, kmax, speed) };
}

/** Turbo en ligne droite, mine quand quelqu'un colle, bouclier et drone sans attendre. */
function wantsItem(race: Race, kart: number, kmax: number, speed: number): boolean {
  const k = race.karts[kart]!;
  if (!k.item || k.itemRoll > 0) return false;
  if (k.item === "turbo") return kmax < 0.015 && speed > 14;
  if (k.item === "mine") {
    const me = race.progress(kart);
    return race.karts.some((_, j) => j !== kart && me - race.progress(j) > 3 && me - race.progress(j) < 25);
  }
  return true;
}
