export const BALL_RADIUS = 0.085;
export const CUP_RADIUS = 0.16;
/** Au-delà de cette vitesse (m/s) la balle passe au-dessus du trou. */
export const MAX_SINK_SPEED = 2.6;
export const MIN_SHOT_SPEED = 0.35;
export const MAX_SHOT_SPEED = 8;
/** Toutes les surfaces jouables sont à y ≥ 0 : sous ce seuil la balle a quitté la piste. */
export const OUT_OF_BOUNDS_DEPTH = 0.15;
export const PENALTY_STROKES = 1;
/** Couleur de la balle de chaque siège. */
export const PLAYER_COLORS = ["#ffffff", "#ff6fb1", "#52dcff", "#ffd166"] as const;

export function shotSpeed(power: number): number {
  const p = Math.min(1, Math.max(0, power));
  return MIN_SHOT_SPEED + p * p * (MAX_SHOT_SPEED - MIN_SHOT_SPEED);
}

export function canSink(dx: number, dz: number, speed: number): boolean {
  return Math.sqrt(dx * dx + dz * dz) <= CUP_RADIUS - BALL_RADIUS * 0.25 && speed <= MAX_SINK_SPEED;
}

/** Nombre de coups après lequel le trou est abandonné. */
export function strokeCap(par: number): number {
  return par + 4;
}

export function scoreLabel(strokes: number, par: number): string {
  if (strokes === 1) return "Trou en un !";
  const diff = strokes - par;
  const labels: Record<number, string> = {
    [-3]: "Albatros",
    [-2]: "Eagle",
    [-1]: "Birdie",
    0: "Par",
    1: "Bogey",
    2: "Double bogey",
    3: "Triple bogey",
  };
  return labels[diff] ?? (diff > 0 ? `+${diff}` : `${diff}`);
}

export interface HoleScore {
  par: number;
  strokes: number | null;
}

export function totals(card: readonly HoleScore[]): { strokes: number; par: number; toPar: number } {
  let strokes = 0;
  let par = 0;
  for (const h of card) {
    if (h.strokes === null) continue;
    strokes += h.strokes;
    par += h.par;
  }
  return { strokes, par, toPar: strokes - par };
}

export function formatToPar(toPar: number): string {
  return toPar === 0 ? "E" : toPar > 0 ? `+${toPar}` : `${toPar}`;
}
