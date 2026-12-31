import type { RoundResult } from "./sim";

/** Barème arcade : manche gagnée, santé restante (par pour cent), secondes restantes, finitions. */
export const SCORE = { win: 10_000, life: 100, time: 100, perfect: 20_000, super: 5_000 } as const;

export interface FightScore {
  win: number;
  life: number;
  time: number;
  finish: number;
  total: number;
}

/** Points du joueur `who` sur les manches qu'il a gagnées. */
export function fightScore(results: readonly RoundResult[], who: 0 | 1 = 0): FightScore {
  const s = { win: 0, life: 0, time: 0, finish: 0, total: 0 };
  for (const r of results) {
    if (r.winner !== who) continue;
    s.win += SCORE.win;
    s.life += Math.round(r.life * 100) * SCORE.life;
    s.time += r.time * SCORE.time;
    s.finish += r.how === "perfect" ? SCORE.perfect : r.how === "super" ? SCORE.super : 0;
  }
  s.total = s.win + s.life + s.time + s.finish;
  return s;
}
