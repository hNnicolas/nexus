import { describe, expect, it } from "vitest";
import { fightScore, SCORE } from "./score";

describe("score arcade", () => {
  it("compte les manches gagnées du joueur avec santé, temps et finitions", () => {
    const s = fightScore([
      { winner: 0, how: "perfect", life: 1, time: 80 },
      { winner: 1, how: "ko", life: 0.4, time: 50 },
      { winner: 0, how: "super", life: 0.255, time: 12 },
    ]);
    expect(s).toEqual({
      win: 2 * SCORE.win,
      life: (100 + 26) * SCORE.life,
      time: 92 * SCORE.time,
      finish: SCORE.perfect + SCORE.super,
      total: 2 * SCORE.win + 126 * SCORE.life + 92 * SCORE.time + SCORE.perfect + SCORE.super,
    });
  });

  it("ne donne rien sur une égalité ni pour l'adversaire", () => {
    expect(fightScore([{ winner: null, how: "draw", life: 0, time: 0 }]).total).toBe(0);
    expect(fightScore([{ winner: 0, how: "time", life: 0.5, time: 0 }], 1).total).toBe(0);
  });
});
