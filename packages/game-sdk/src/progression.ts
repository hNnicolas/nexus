/** Niveau n atteint à 50·n·(n−1) XP cumulée. */
export function xpForLevel(level: number): number {
  return 50 * level * (level - 1);
}

export function levelForXp(xp: number): number {
  let level = 1;
  while (xpForLevel(level + 1) <= xp) level++;
  return level;
}

export const XP_PER_FINISHED_GAME = 40;
export const XP_PERSONAL_BEST_BONUS = 20;

/** Règle unique, appliquée par le SDK invité et par le serveur. */
export function xpForResult(personalBest: boolean): number {
  return XP_PER_FINISHED_GAME + (personalBest ? XP_PERSONAL_BEST_BONUS : 0);
}
