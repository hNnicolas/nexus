import { Btn, METER_MAX, type Match } from "./sim";

export type Difficulty = "easy" | "normal" | "hard";

const LEVELS: Record<Difficulty, { think: number; block: number; attack: number; combo: number; anti: number }> = {
  easy: { think: 20, block: 0.2, attack: 0.35, combo: 0.1, anti: 0.1 },
  normal: { think: 11, block: 0.5, attack: 0.55, combo: 0.45, anti: 0.35 },
  hard: { think: 5, block: 0.8, attack: 0.7, combo: 0.85, anti: 0.7 },
};

export interface Cpu {
  level: Difficulty;
  seed: number;
  wait: number;
  hold: number;
  /** Une touche d'attaque relâchée une image, pour que l'appui suivant compte. */
  release: boolean;
}

export const createCpu = (level: Difficulty, seed = 1): Cpu => ({ level, seed: seed || 1, wait: 0, hold: 0, release: false });

const rand = (c: Cpu) => (c.seed = (c.seed * 16807) % 2147483647) / 2147483647;

/** Boutons tenus par l'ordinateur pour le combattant `me`, à cette image. Déterministe pour une même graine. */
export function cpuInput(m: Match, me: 0 | 1, c: Cpu): number {
  const f = m.f[me];
  const o = m.f[1 - me]!;
  const lv = LEVELS[c.level];
  if (m.phase !== "fight") return 0;
  if (c.release) {
    c.release = false;
    return c.hold & (Btn.left | Btn.right);
  }
  const fwd = f.facing === 1 ? Btn.right : Btn.left;
  const back = f.facing === 1 ? Btn.left : Btn.right;
  const dist = Math.abs(o.x - f.x);
  const threat =
    (o.state === "attack" && o.move !== null && o.t < o.def.moves[o.move].startup + o.def.moves[o.move].active && dist < o.def.moves[o.move].reach[1] + 0.8) ||
    m.projectiles.some((p) => p.owner !== me && Math.abs(p.x - f.x) < 3.5 && Math.sign(f.x - p.x) === Math.sign(p.vx));

  // Garde maintenue tant que la menace dure.
  if (c.hold === back && threat) return back;
  if (--c.wait > 0) return c.hold;
  c.wait = lv.think + Math.floor(rand(c) * lv.think);

  const press = (btn: number, keep = 0) => {
    c.hold = keep;
    c.release = true;
    return btn | keep;
  };
  const moves = f.def.moves;
  const lightReach = moves.light.reach[1];
  const ranged = !!moves.special.projectile;
  const techRanged = !!moves.tech.projectile;

  if (threat && rand(c) < lv.block) return (c.hold = back);
  if (o.state === "jump" && dist < 2.2 && rand(c) < lv.anti) return press(rand(c) < 0.6 ? Btn.down | Btn.special : Btn.heavy);
  // Enchaînement : coup suivant dès que le précédent a porté (rapide, fort, puis technique ou furie).
  if (f.state === "attack" && f.connected && rand(c) < lv.combo) {
    c.wait = 2;
    if (f.meter >= METER_MAX && f.move !== "super" && rand(c) < 0.5) return press(Btn.light | Btn.heavy);
    if (f.move === "light") return press(f.chain < 1 && rand(c) < 0.6 ? Btn.light : Btn.heavy);
    if (f.move === "heavy") return press(rand(c) < 0.5 ? fwd | Btn.special : Btn.special);
  }
  if (f.meter >= METER_MAX && dist < (moves.super.projectile ? 8 : 1.8) && rand(c) < lv.attack) return press(Btn.light | Btn.heavy);
  if (dist < lightReach + 0.2) {
    const r = rand(c);
    if (r < lv.attack * 0.6) return press(Btn.light);
    if (r < lv.attack) return press(rand(c) < 0.7 ? Btn.heavy : Btn.special);
    if (r < lv.attack + 0.15) return (c.hold = back);
    return press(Btn.down | back);
  }
  if ((ranged || techRanged) && dist > 3.5 && rand(c) < lv.attack * 0.7) return press(techRanged && (!ranged || rand(c) < 0.5) ? fwd | Btn.special : Btn.special);
  if (!techRanged && dist > 1.6 && dist < 3.2 && rand(c) < lv.attack * 0.3) return press(fwd | Btn.special);
  if (dist > 4 && rand(c) < 0.1) return (c.hold = Btn.up | fwd);
  if (dist < moves.heavy.reach[1] + 0.3 && rand(c) < lv.attack * 0.5) return press(Btn.heavy);
  return (c.hold = rand(c) < 0.85 ? fwd : back);
}

/** Mannequin d'entraînement : immobile, en garde, qui saute à intervalles réguliers, ou l'ordinateur. */
export type Dummy = "stand" | "guard" | "jump" | "cpu";

export function dummyInput(m: Match, kind: Exclude<Dummy, "cpu">): number {
  if (m.phase !== "fight" || kind === "stand") return 0;
  if (kind === "guard") return Btn.guard;
  return m.frame % 80 < 4 ? Btn.up : 0;
}
