/**
 * Les fonctions transcendantes de Math ne sont pas garanties identiques d'un moteur JS à l'autre.
 * Tout ce qui alimente la simulation passe par ici : uniquement +, −, ×, ÷ et sqrt, arrondis exactement par IEEE 754.
 */
const HALF_PI = 1.5707963267948966;

export function sinCos(x: number): [number, number] {
  const k = Math.round(x / HALF_PI);
  const r = x - k * HALF_PI;
  const r2 = r * r;
  const s =
    r * (1 + r2 * (-1 / 6 + r2 * (1 / 120 + r2 * (-1 / 5040 + r2 * (1 / 362880 + r2 * (-1 / 39916800 + r2 / 6227020800))))));
  const c =
    1 + r2 * (-1 / 2 + r2 * (1 / 24 + r2 * (-1 / 720 + r2 * (1 / 40320 + r2 * (-1 / 3628800 + r2 / 479001600)))));
  switch (((k % 4) + 4) % 4) {
    case 0:
      return [s, c];
    case 1:
      return [c, -s];
    case 2:
      return [-s, -c];
    default:
      return [-c, s];
  }
}

export function length2(x: number, y: number): number {
  return Math.sqrt(x * x + y * y);
}

/** Quaternion de la rotation d'angle θ autour d'un axe unitaire, à partir de cos θ et sin θ (sans trigonométrie). */
export function quatFromCosSin(axis: readonly [number, number, number], cos: number, sin: number): [number, number, number, number] {
  const w = Math.sqrt(Math.max(0, (1 + cos) / 2));
  const s = (sin < 0 ? -1 : 1) * Math.sqrt(Math.max(0, (1 - cos) / 2));
  return [axis[0] * s, axis[1] * s, axis[2] * s, w];
}
