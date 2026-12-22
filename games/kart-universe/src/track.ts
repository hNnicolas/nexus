/** Circuit défini par sa ligne médiane fermée ; tout le calcul n'utilise que + − × ÷ et sqrt. */

export interface BoostPad {
  /** Abscisse curviligne du début du tapis, en mètres depuis la ligne de départ. */
  s: number;
  /** Décalage latéral du centre du tapis (positif à droite). */
  offset: number;
}

export interface TrackTheme {
  sky: { top: string; horizon: string };
  ground: string;
  asphalt: string;
  curbs: [string, string];
  /** Néon principal (bords de piste, barrières) et secondaire (vibreurs, portique). */
  accent: string;
  glow: string;
  /** "neon" : colonie spatiale de nuit ; "day" : circuit côtier en plein soleil. */
  style?: "neon" | "day";
  /** Décor de jour : île entourée par la mer, ou vallée bordée de collines au soleil couchant. */
  setting?: "island" | "valley";
}

export interface TrackDef {
  id: string;
  name: string;
  /** Une phrase pour la page du jeu. */
  tagline: string;
  /**
   * Points de contrôle de la ligne médiane, dans l'ordre de course ; le premier est sur la ligne de départ.
   * Troisième coordonnée facultative : hauteur (m), pour un pont qui enjambe un autre tronçon.
   */
  points: readonly (readonly [number, number] | readonly [number, number, number])[];
  width: number;
  laps: number;
  boostPads: readonly BoostPad[];
  theme: TrackTheme;
}

export interface TrackGeometry {
  def: TrackDef;
  length: number;
  halfWidth: number;
  /** Bande d'herbe entre la piste et le mur. */
  shoulder: number;
  x: Float64Array;
  z: Float64Array;
  /** Hauteur de la chaussée ; nulle partout sur un circuit plat. */
  y: Float64Array;
  /** Tangente unitaire au point d'échantillon. */
  tx: Float64Array;
  tz: Float64Array;
  /** Abscisse curviligne cumulée. */
  s: Float64Array;
  /** Courbure (1/rayon) absolue, lissée sur quelques mètres. */
  curvature: Float64Array;
  count: number;
}

export interface TrackPoint {
  index: number;
  s: number;
  /** Décalage latéral signé : positif à droite du sens de course. */
  offset: number;
  x: number;
  z: number;
  tx: number;
  tz: number;
}

const SAMPLE_STEP = 1;
const SHOULDER = 3;

function catmull(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

export function buildTrack(def: TrackDef): TrackGeometry {
  const pts = def.points;
  const n = pts.length;
  const xs: number[] = [];
  const zs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n]!;
    const p1 = pts[i]!;
    const p2 = pts[(i + 1) % n]!;
    const p3 = pts[(i + 2) % n]!;
    const dx = p2[0] - p1[0];
    const dz = p2[1] - p1[1];
    const steps = Math.max(2, Math.ceil(Math.sqrt(dx * dx + dz * dz) / SAMPLE_STEP));
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      xs.push(catmull(p0[0], p1[0], p2[0], p3[0], t));
      zs.push(catmull(p0[1], p1[1], p2[1], p3[1], t));
      // Hauteur lissée (smoothstep) plutôt que spline : jamais de creux sous le sol ni de bosse parasite.
      const h1 = p1[2] ?? 0;
      const h2 = p2[2] ?? 0;
      ys.push(h1 + (h2 - h1) * t * t * (3 - 2 * t));
    }
  }
  const count = xs.length;
  const x = Float64Array.from(xs);
  const z = Float64Array.from(zs);
  const y = Float64Array.from(ys);
  const tx = new Float64Array(count);
  const tz = new Float64Array(count);
  const s = new Float64Array(count);
  let length = 0;
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count;
    const dx = x[j]! - x[i]!;
    const dz = z[j]! - z[i]!;
    const len = Math.sqrt(dx * dx + dz * dz);
    s[i] = length;
    tx[i] = dx / len;
    tz[i] = dz / len;
    length += len;
  }
  const raw = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const a = (i - 1 + count) % count;
    // Variation de la tangente par mètre : |t_i − t_{i−1}| / pas.
    const dx = tx[i]! - tx[a]!;
    const dz = tz[i]! - tz[a]!;
    const step = s[i]! - s[a]! + (i === 0 ? length : 0);
    raw[i] = Math.sqrt(dx * dx + dz * dz) / step;
  }
  const curvature = new Float64Array(count);
  const R = 3;
  for (let i = 0; i < count; i++) {
    let sum = 0;
    for (let k = -R; k <= R; k++) sum += raw[(i + k + count) % count]!;
    curvature[i] = sum / (2 * R + 1);
  }
  return { def, length, halfWidth: def.width / 2, shoulder: SHOULDER, x, z, y, tx, tz, s, curvature, count };
}

/** Normalise une abscisse curviligne dans [0, longueur). */
export function wrapS(track: TrackGeometry, s: number): number {
  const L = track.length;
  return s - Math.floor(s / L) * L;
}

/** Index de l'échantillon qui précède l'abscisse s. */
export function indexAt(track: TrackGeometry, s: number): number {
  const v = wrapS(track, s);
  let lo = 0;
  let hi = track.count - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (track.s[mid]! <= v) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Point de la ligne médiane à l'abscisse s, avec sa tangente. */
export function pointAt(track: TrackGeometry, s: number): { x: number; z: number; tx: number; tz: number } {
  const v = wrapS(track, s);
  const i = indexAt(track, v);
  const t = v - track.s[i]!;
  return { x: track.x[i]! + track.tx[i]! * t, z: track.z[i]! + track.tz[i]! * t, tx: track.tx[i]!, tz: track.tz[i]! };
}

/**
 * Projette (px, pz) sur la ligne médiane. Avec `hint`, ne cherche qu'autour de cet index :
 * un kart ne parcourt jamais plus de quelques mètres par tick.
 */
export function project(track: TrackGeometry, px: number, pz: number, hint = -1): TrackPoint {
  const { count } = track;
  const from = hint < 0 ? 0 : hint - 12;
  const to = hint < 0 ? count - 1 : hint + 12;
  let best = -1;
  let bestD = Infinity;
  let bestT = 0;
  for (let k = from; k <= to; k++) {
    const i = ((k % count) + count) % count;
    const j = (i + 1) % count;
    const sx = track.x[j]! - track.x[i]!;
    const sz = track.z[j]! - track.z[i]!;
    const len2 = sx * sx + sz * sz;
    let t = ((px - track.x[i]!) * sx + (pz - track.z[i]!) * sz) / len2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = track.x[i]! + sx * t - px;
    const qz = track.z[i]! + sz * t - pz;
    const d = qx * qx + qz * qz;
    if (d < bestD) {
      bestD = d;
      best = i;
      bestT = t;
    }
  }
  const i = best;
  const j = (i + 1) % count;
  const segLen = (j === 0 ? track.length : track.s[j]!) - track.s[i]!;
  const cx = track.x[i]! + (track.x[j]! - track.x[i]!) * bestT;
  const cz = track.z[i]! + (track.z[j]! - track.z[i]!) * bestT;
  const txi = track.tx[i]!;
  const tzi = track.tz[i]!;
  // Droite du sens de course : (−tz, tx), cohérent avec la convention de rotation des karts.
  const offset = (px - cx) * -tzi + (pz - cz) * txi;
  return { index: i, s: track.s[i]! + segLen * bestT, offset, x: cx, z: cz, tx: txi, tz: tzi };
}
