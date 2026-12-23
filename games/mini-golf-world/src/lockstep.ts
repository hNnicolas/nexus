import type { LogEntry } from "@nexus/shared-types";
import type { MiniGolfMatch } from "./match";

export interface OutgoingShot {
  hole: number;
  tick: number;
  vx: number;
  vz: number;
  /** Salon : siège pour lequel l'écran joue. */
  seat?: number;
}

/**
 * Synchronise une partie en ligne sans simulation serveur : les coups des autres joueurs sont appliqués
 * au tick exact où ils ont été joués. Tant qu'un joueur distant vise, sa simulation reste figée au début
 * de sa visée ; à l'arrivée du coup, elle rattrape les ticks écoulés puis tire.
 */
export interface Lockstep {
  readonly match: MiniGolfMatch;
  /** "all" : écran d'un salon, qui joue tour à tour pour chaque téléphone. */
  readonly seat: number | "all";
  /** Le joueur actif est distant et n'a pas encore joué. */
  readonly waiting: boolean;
  /** Coups reçus incohérents avec la simulation locale (jamais attendu : la physique est déterministe). */
  readonly desyncs: number;
  /** Entrée du journal du serveur, dans l'ordre. */
  push(entry: LogEntry): void;
  /** Tir du joueur local ; renvoie le coup à envoyer, ou null s'il est refusé. */
  shoot(vx: number, vz: number): OutgoingShot | null;
  /**
   * Avance d'au plus `steps` ticks en temps réel, plus jusqu'à `catchUp` ticks de rattrapage.
   * Avec `untilIdle`, s'arrête aussi quand c'est au joueur local de viser. Renvoie le nombre de ticks joués.
   */
  advance(steps: number, catchUp: number, untilIdle?: boolean): number;
}

export function createLockstep(match: MiniGolfMatch, seat: number | "all"): Lockstep {
  const local = (s: number) => seat === "all" || s === seat;
  const queues: LogEntry[][] = Array.from({ length: match.playerCount }, () => []);
  const forfeited = new Set<number>();
  let ownEchoes = 0;
  let waiting = false;
  let desyncs = 0;

  return {
    match,
    seat,
    get waiting() {
      return waiting;
    },
    get desyncs() {
      return desyncs;
    },
    push(entry) {
      if (entry.type === "shot" && local(entry.seat) && ownEchoes > 0) {
        ownEchoes--;
        return;
      }
      queues[entry.seat]?.push(entry);
    },
    shoot(vx, vz) {
      const sim = match.sim;
      if (match.finished || !local(match.active)) return null;
      const shot = { hole: sim.holeIndex, tick: sim.tick, vx, vz };
      if (!match.shoot(vx, vz)) return null;
      ownEchoes++;
      return shot;
    },
    advance(steps, catchUp, untilIdle = false) {
      let played = 0;
      let realtime = 0;
      let extra = 0;
      waiting = false;
      while (!match.finished) {
        const active = match.active;
        const sim = match.sim;
        // Les coups du joueur local présents dans le journal (reconnexion) se rejouent comme ceux des autres.
        const replaying = queues[active]!.length > 0;
        if (seat === "all" && forfeited.has(active) && !replaying && sim.phase === "aiming") {
          match.concede();
          continue;
        }
        if (local(active) && sim.phase === "aiming" && untilIdle && !replaying) break;
        if ((!local(active) || replaying) && sim.phase === "aiming") {
          const head = queues[active]![0];
          if (head?.type === "forfeit") {
            forfeited.add(active);
            queues[active]!.shift();
            continue;
          }
          if (head?.type === "shot") {
            if (head.hole !== sim.holeIndex || head.tick < sim.tick) {
              desyncs++;
              queues[active]!.shift();
              continue;
            }
            if (head.tick > sim.tick) {
              if (extra >= catchUp) break;
              match.step();
              extra++;
              played++;
              continue;
            }
            if (!match.shoot(head.vx, head.vz)) desyncs++;
            queues[active]!.shift();
            continue;
          }
          if (forfeited.has(active)) {
            match.concede();
            continue;
          }
          waiting = true;
          break;
        }
        if (realtime >= steps) break;
        match.step();
        realtime++;
        played++;
      }
      return played;
    },
  };
}
