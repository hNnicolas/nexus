import type RAPIER_NS from "@dimforge/rapier3d-deterministic-compat";
import type { CourseDef } from "./course";
import { totals } from "./rules";
import { createSimulation, type MiniGolfSimulation, type SimEvent, type SimOptions } from "./simulation";

export const MAX_PLAYERS = 4;

export type MatchEvent = SimEvent | { type: "turn"; player: number } | { type: "matchFinished" };

export interface MatchStanding {
  player: number;
  strokes: number;
  toPar: number;
  rank: number;
}

/**
 * Partie à tour de rôle sur un même appareil : une simulation par joueur, chacun joue le trou en entier
 * avant de passer la main. Seule la simulation active avance.
 */
export interface MiniGolfMatch {
  readonly playerCount: number;
  readonly active: number;
  readonly hole: number;
  readonly finished: boolean;
  readonly sim: MiniGolfSimulation;
  readonly sims: readonly MiniGolfSimulation[];
  /** Tir du joueur actif ; false si la simulation le refuse. */
  shoot(vx: number, vz: number): boolean;
  concede(): boolean;
  step(): void;
  takeEvents(): MatchEvent[];
  standings(): MatchStanding[];
  dispose(): void;
}

export function createMatch(R: typeof RAPIER_NS, course: CourseDef, playerCount: number, options: SimOptions): MiniGolfMatch {
  if (!Number.isInteger(playerCount) || playerCount < 1 || playerCount > MAX_PLAYERS) throw new RangeError("playerCount");
  const sims = Array.from({ length: playerCount }, () => createSimulation(R, course, options));
  // Événements d'un joueur mis de côté quand il a fini son trou : ils ouvrent son prochain tour.
  const pending: SimEvent[][] = sims.map(() => []);
  let active = 0;
  let hole = 0;
  let finished = false;
  let events: MatchEvent[] = sims[0]!.takeEvents();

  const advance = () => {
    if (active + 1 < playerCount) active++;
    else {
      hole++;
      active = 0;
    }
    if (hole >= course.holes.length) {
      finished = true;
      events.push({ type: "matchFinished" });
      return;
    }
    if (playerCount > 1) events.push({ type: "turn", player: active });
    events.push(...pending[active]!, ...sims[active]!.takeEvents());
    pending[active] = [];
  };

  return {
    playerCount,
    get active() {
      return active;
    },
    get hole() {
      return hole;
    },
    get finished() {
      return finished;
    },
    get sim() {
      return sims[active]!;
    },
    sims,
    shoot(vx, vz) {
      if (finished) return false;
      const sim = sims[active]!;
      const ok = sim.shoot(vx, vz);
      if (ok) events.push(...sim.takeEvents());
      return ok;
    },
    concede() {
      if (finished) return false;
      const sim = sims[active]!;
      const ok = sim.concede();
      if (ok) events.push(...sim.takeEvents());
      return ok;
    },
    step() {
      if (finished) return;
      const sim = sims[active]!;
      sim.step();
      const fresh = sim.takeEvents();
      const cut = fresh.findIndex((e) => (e.type === "hole" && e.hole > hole) || e.type === "finished");
      if (cut < 0) {
        events.push(...fresh);
        return;
      }
      events.push(...fresh.slice(0, cut));
      pending[active] = fresh.slice(cut).filter((e) => e.type !== "finished");
      advance();
    },
    takeEvents() {
      const out = events;
      events = [];
      return out;
    },
    standings() {
      const rows = sims.map((s, player) => ({ player, ...totals(s.scorecard) }));
      return rows
        .map((r) => ({ player: r.player, strokes: r.strokes, toPar: r.toPar, rank: 1 + rows.filter((o) => o.strokes < r.strokes).length }))
        .sort((a, b) => a.rank - b.rank || a.player - b.player);
    },
    dispose() {
      for (const s of sims) s.dispose();
    },
  };
}
