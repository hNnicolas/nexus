import { Btn, EX_COST, KNOCKDOWN, METER_MAX, type Match } from "./sim";

export type Difficulty = "easy" | "normal" | "hard";

/** `tech` : chance de dégager une projection ; `read` : chance de lire le niveau d'un coup (garde basse ou debout). */
const LEVELS: Record<Difficulty, { think: number; block: number; attack: number; combo: number; anti: number; tech: number; read: number }> = {
  easy: { think: 20, block: 0.2, attack: 0.35, combo: 0.1, anti: 0.1, tech: 0.1, read: 0.3 },
  normal: { think: 11, block: 0.5, attack: 0.55, combo: 0.45, anti: 0.35, tech: 0.4, read: 0.6 },
  hard: { think: 5, block: 0.8, attack: 0.7, combo: 0.85, anti: 0.7, tech: 0.75, read: 0.9 },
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
  // Saisi : dégage, ou pas, au moment de réagir.
  if (f.state === "thrown") return f.t === Math.min(8, lv.think) && rand(c) < lv.tech ? Btn.light | Btn.heavy : 0;
  // Étourdi : martèle les touches, plus vite aux niveaux élevés (au plus dix appuis par seconde, comme un joueur).
  if (f.state === "dizzy") return m.frame % Math.max(6, Math.floor(lv.think / 2)) === 0 ? (m.frame % 4 < 2 ? Btn.light : Btn.heavy) : 0;
  // Au sol après une chute légère : relevé rapide, parfois en roulant en arrière.
  if (f.state === "knockdown" && !f.hardDown && f.y <= 0 && f.stun === KNOCKDOWN - 4 - (lv.think >> 1) && rand(c) < lv.tech) return Btn.guard | (rand(c) < 0.35 ? (f.facing === 1 ? Btn.left : Btn.right) : 0);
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

  // Garde basse contre un coup bas, debout contre une attaque sautée.
  const omv = o.move ? o.def.moves[o.move] : null;
  const guard = back | (omv?.level === "low" ? Btn.down : 0);
  // Garde maintenue tant que la menace dure ; le niveau du coup se lit (ou pas) selon le niveau.
  if ((c.hold & ~Btn.down) === back && threat) return o.y > 0.3 ? back : c.hold === guard || rand(c) < lv.read ? (c.hold = guard) : c.hold;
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
  const rev = moves.rev;
  // Coup fort ajouté à la technique : version renforcée, quand la jauge le permet sans entamer une furie proche.
  const exBtn = () => (f.meter >= EX_COST && f.meter < METER_MAX - EX_COST / 2 && rand(c) < lv.combo * 0.4 ? Btn.heavy : 0);

  // Adversaire étourdi ou garde brisée : s'approcher et placer le plus gros enchaînement.
  if ((o.state === "dizzy" || o.state === "broken") && rand(c) < lv.combo + 0.1) {
    c.wait = 2;
    if (dist > moves.heavy.reach[1]) return (c.hold = fwd);
    return press(f.meter >= METER_MAX && rand(c) < 0.6 ? Btn.super : Btn.heavy);
  }
  // Adversaire au sol et loin : le temps d'une provocation.
  if (o.state === "knockdown" && dist > 3.5 && o.meter > 0 && rand(c) < 0.2) return press(Btn.taunt);
  if (threat && rand(c) < lv.block) return (c.hold = o.y > 0.3 ? back : rand(c) < lv.read ? guard : back);
  if (o.state === "jump" && dist < 2.2 && rand(c) < lv.anti) return press(rand(c) < 0.6 ? Btn.down | Btn.special : Btn.heavy);
  // Enchaînement : coup suivant dès que le précédent a porté (rapide, fort, puis technique ou furie).
  if (f.state === "attack" && f.connected && rand(c) < lv.combo) {
    c.wait = 2;
    if (f.meter >= METER_MAX && f.move !== "super" && rand(c) < 0.5) return press(Btn.super);
    if (f.move === "light" || f.move === "low") return press(f.chain < 1 && rand(c) < 0.6 ? Btn.light : Btn.heavy);
    if (f.move === "heavy") {
      const r = rand(c);
      return press((r < 0.4 ? fwd | Btn.special : r < 0.7 && !rev.projectile && !rev.counter ? back | Btn.special : Btn.special) | exBtn());
    }
  }
  // Parade : un coup au corps à corps qui part de près se renvoie.
  if (o.state === "attack" && omv && !omv.projectile && !omv.grab && o.t < omv.startup - 2 && dist < omv.reach[1] + 0.5 && rand(c) < lv.read * 0.5) {
    if (moves.super.counter && f.meter >= METER_MAX) return press(Btn.super);
    if (moves.tech.counter) return press(fwd | Btn.special);
    if (rev.counter) return press(back | Btn.special);
  }
  // Ruée qui traverse : passe dans le dos d'un adversaire à mi-distance.
  if (moves.special.through && dist > 1.4 && dist < 3 && rand(c) < lv.attack * 0.3) return press(Btn.special);
  // Garde tenue : une saisie de commande la traverse.
  if (o.state === "block" && dist < 2.4 && rand(c) < lv.read * 0.4) {
    if (moves.super.grab && f.meter >= METER_MAX) return press(Btn.super);
    if (moves.tech.grab) return press(fwd | Btn.special);
  }
  if (f.meter >= METER_MAX && !moves.super.counter && dist < (moves.super.projectile ? 8 : moves.super.lunge ? 1.4 + moves.super.lunge : 1.8) && rand(c) < lv.attack) return press(Btn.super);
  if (dist < lightReach + 0.2) {
    const r = rand(c);
    // Au contact : projection, coups bas pour passer une garde debout, balayage.
    if (dist < 1.25 && r < lv.attack * 0.25) return press(Btn.light | Btn.heavy);
    // Coup plongeant contre une garde basse.
    if ((o.state === "crouch" || (o.state === "block" && (o.prev & Btn.down) !== 0)) && r < lv.attack * 0.45) return press(fwd | Btn.heavy);
    if (r < lv.attack * 0.6) return press(rand(c) < 0.35 ? Btn.down | Btn.light : Btn.light);
    if (r < lv.attack) return press(rand(c) < 0.25 ? Btn.down | Btn.heavy : rand(c) < 0.7 ? Btn.heavy : Btn.special);
    if (r < lv.attack + 0.15) return (c.hold = back);
    return (c.hold = back | Btn.down);
  }
  if ((ranged || techRanged) && dist > 3.5 && rand(c) < lv.attack * 0.7) return press(techRanged && (!ranged || rand(c) < 0.5) ? fwd | Btn.special : Btn.special);
  if (!techRanged && dist > 1.6 && dist < 3.2 && rand(c) < lv.attack * 0.3) return press(fwd | Btn.special | exBtn());
  // Technique du revers : tir ou piège à distance, ruée à mi-distance.
  if (rev.projectile && dist > 2.6 && rand(c) < lv.attack * 0.35) return press(back | Btn.special | exBtn());
  if (!rev.projectile && !rev.counter && (rev.lunge ?? 0) > 0.6 && dist > 1.4 && dist < 1.4 + (rev.lunge ?? 0) && rand(c) < lv.attack * 0.25) return press(back | Btn.special | exBtn());
  if (dist > 1.2 && dist < moves.command.reach[1] + (moves.command.lunge ?? 0) && rand(c) < lv.attack * 0.12) return press(fwd | Btn.heavy);
  if (dist > 4 && rand(c) < 0.1) return (c.hold = Btn.up | fwd);
  if (dist < moves.heavy.reach[1] + 0.3 && rand(c) < lv.attack * 0.5) return press(Btn.heavy);
  return (c.hold = rand(c) < 0.85 ? fwd : back);
}

/** Mannequin d'entraînement : immobile, en garde haute, basse ou changeante, qui saute à intervalles réguliers, ou l'ordinateur. */
export type Dummy = "stand" | "guard" | "low" | "mixed" | "jump" | "cpu";

export function dummyInput(m: Match, kind: Exclude<Dummy, "cpu">): number {
  if (m.phase !== "fight" || kind === "stand") return 0;
  if (kind === "guard") return Btn.guard;
  if (kind === "low") return Btn.guard | Btn.down;
  // Garde changeante : haute ou basse au hasard (mais reproductible), toutes les trois quarts de seconde.
  if (kind === "mixed") {
    const low = (Math.imul(Math.floor(m.frame / 45) + 1, 2654435761) >>> 0) % 2 === 0;
    return low ? Btn.guard | Btn.down : Btn.guard;
  }
  return m.frame % 80 < 4 ? Btn.up : 0;
}
