import { beforeAll, describe, expect, it } from "vitest";
import { CORAL_REEF } from "./course";
import { createMatch, type MatchEvent, type MiniGolfMatch } from "./match";
import { loadRapier } from "./physics";
import { replayRound } from "./simulation";

type Rapier = Awaited<ReturnType<typeof loadRapier>>;
let R: Rapier;

beforeAll(async () => {
  R = await loadRapier();
});

/** Vise droit sur le trou à une vitesse fixe : assez pour finir chaque trou dans la limite de coups. */
function playOut(match: MiniGolfMatch): MatchEvent[] {
  const log: MatchEvent[] = [...match.takeEvents()];
  let guard = 0;
  while (!match.finished) {
    if (++guard > 120 * 60 * 40) throw new Error("match stuck");
    const sim = match.sim;
    if (sim.phase === "aiming") {
      const b = sim.physics.ball.translation();
      const c = sim.cup();
      const dx = c.x - b.x;
      const dz = c.z - b.z;
      const d = Math.sqrt(dx * dx + dz * dz);
      const speed = Math.min(8, Math.max(0.35, d * 0.9));
      match.shoot((dx / d) * speed, (dz / d) * speed);
    }
    match.step();
    log.push(...match.takeEvents());
  }
  return log;
}

describe("match", () => {
  it("lets each player finish a hole before passing the turn", () => {
    const match = createMatch(R, CORAL_REEF, 3, { reducedMotion: true });
    const log = playOut(match);
    const turns = log.filter((e) => e.type === "turn").map((e) => (e.type === "turn" ? e.player : -1));
    const holes = CORAL_REEF.holes.length;
    expect(turns).toEqual(Array.from({ length: holes * 3 - 1 }, (_, i) => (i + 1) % 3));
    expect(log.filter((e) => e.type === "hole")).toHaveLength(holes * 3);
    expect(log.filter((e) => e.type === "finished")).toHaveLength(0);
    expect(log.at(-1)).toEqual({ type: "matchFinished" });
    for (const sim of match.sims) expect(sim.scorecard.every((h) => h.strokes !== null)).toBe(true);
    match.dispose();
  });

  it("keeps each player's round replayable on its own", () => {
    const match = createMatch(R, CORAL_REEF, 2, { reducedMotion: false });
    playOut(match);
    for (const sim of match.sims) {
      const verdict = replayRound(R, CORAL_REEF, sim.proof(), { maxTicks: 120 * 60 * 20, maxShots: 60 });
      expect(verdict.ok).toBe(true);
      if (verdict.ok) expect(verdict.scorecard).toEqual(sim.scorecard);
    }
    match.dispose();
  });

  it("ranks players by total strokes with shared ranks on ties", () => {
    const match = createMatch(R, CORAL_REEF, 2, { reducedMotion: true });
    playOut(match);
    const standings = match.standings();
    expect(standings.map((s) => s.player).sort()).toEqual([0, 1]);
    // Même stratégie, même physique : égalité parfaite.
    expect(standings.every((s) => s.rank === 1)).toBe(true);
    match.dispose();
  });

  it("plays a solo match without turn events", () => {
    const match = createMatch(R, CORAL_REEF, 1, { reducedMotion: true });
    const log = playOut(match);
    expect(log.some((e) => e.type === "turn")).toBe(false);
    expect(log.at(-1)).toEqual({ type: "matchFinished" });
    match.dispose();
  });

  it("rejects invalid player counts", () => {
    expect(() => createMatch(R, CORAL_REEF, 0, { reducedMotion: true })).toThrow(RangeError);
    expect(() => createMatch(R, CORAL_REEF, 5, { reducedMotion: true })).toThrow(RangeError);
  });
});
