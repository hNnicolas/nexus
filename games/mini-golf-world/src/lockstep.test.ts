import { beforeAll, describe, expect, it } from "vitest";
import type { LogEntry } from "@nexus/shared-types";
import { NEON_CITY, type CourseDef } from "./course";
import { createLockstep, type Lockstep } from "./lockstep";
import { createMatch } from "./match";
import { loadRapier } from "./physics";

type Rapier = Awaited<ReturnType<typeof loadRapier>>;
let R: Rapier;

beforeAll(async () => {
  R = await loadRapier();
});

function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Client {
  ls: Lockstep;
  inbox: { at: number; entry: LogEntry }[];
  aimUntil: number | null;
  gone: boolean;
  stepsPerFrame: number;
}

/** Serveur réduit à son rôle : ordonner les entrées et les diffuser avec une latence par client. */
function network(course: CourseDef, players: number, seed: number) {
  const rand = mulberry32(seed);
  const log: LogEntry[] = [];
  const clients: Client[] = Array.from({ length: players }, (_, seat) => ({
    ls: createLockstep(createMatch(R, course, players, { reducedMotion: false }), seat),
    inbox: [],
    aimUntil: null,
    gone: false,
    stepsPerFrame: [1, 2, 3][seat % 3]!,
  }));
  let frame = 0;
  const broadcast = (entry: LogEntry) => {
    log.push(entry);
    for (const c of clients) c.inbox.push({ at: frame + 1 + Math.floor(rand() * 20), entry });
  };
  const tick = () => {
    frame++;
    for (const c of clients) {
      if (c.gone) continue;
      while (c.inbox[0] && c.inbox[0].at <= frame) c.ls.push(c.inbox.shift()!.entry);
      c.ls.advance(c.stepsPerFrame, 240);
      const sim = c.ls.match.sim;
      if (c.ls.match.active === c.ls.seat && sim.phase === "aiming" && !c.ls.match.finished) {
        c.aimUntil ??= frame + Math.floor(rand() * 40);
        if (frame >= c.aimUntil) {
          c.aimUntil = null;
          const b = sim.physics.ball.translation();
          const cup = sim.cup();
          const dx = cup.x - b.x;
          const dz = cup.z - b.z;
          const d = Math.hypot(dx, dz);
          const speed = Math.min(8, Math.max(0.35, d * (0.7 + rand() * 0.5)));
          const shot = c.ls.shoot((dx / d) * speed, (dz / d) * speed);
          if (shot) broadcast({ type: "shot", seat: c.ls.seat, ...shot });
        }
      }
    }
  };
  return { clients, log, tick, broadcast, frame: () => frame };
}

const cards = (ls: Lockstep) => ls.match.sims.map((s) => s.scorecard.map((h) => h.strokes));

describe("lockstep", () => {
  it("keeps every client on the same scorecards despite latency and frame rates", () => {
    const net = network(NEON_CITY, 3, 11);
    while (!net.clients.every((c) => c.ls.match.finished)) {
      net.tick();
      if (net.frame() > 200_000) throw new Error("stuck");
    }
    const reference = cards(net.clients[0]!.ls);
    expect(reference.flat().every((s) => s !== null)).toBe(true);
    for (const c of net.clients) {
      expect(cards(c.ls)).toEqual(reference);
      expect(c.ls.desyncs).toBe(0);
    }
  });

  it("concedes the remaining holes of a player who forfeits", () => {
    const net = network(NEON_CITY, 3, 5);
    while (net.clients[0]!.ls.match.hole < 1) net.tick();
    net.clients[2]!.gone = true;
    net.broadcast({ type: "forfeit", seat: 2 });
    while (!net.clients.slice(0, 2).every((c) => c.ls.match.finished)) {
      net.tick();
      if (net.frame() > 200_000) throw new Error("stuck");
    }
    const [a, b] = net.clients;
    expect(cards(a!.ls)).toEqual(cards(b!.ls));
    const conceded = cards(a!.ls)[2]!;
    expect(conceded.slice(1)).toEqual(NEON_CITY.holes.slice(1).map((h) => h.par + 4));
  });

  it("rebuilds the same match from the log after a reconnection", () => {
    const net = network(NEON_CITY, 2, 23);
    while (net.clients[0]!.ls.match.hole < 2) net.tick();
    const fresh = createLockstep(createMatch(R, NEON_CITY, 2, { reducedMotion: false }), 1);
    for (const e of net.log) fresh.push(e);
    fresh.advance(10_000_000, 10_000_000, true);
    const live = net.clients[0]!.ls.match.sims;
    for (let i = 0; i < 2; i++) {
      const done = (s: typeof live[number]) => s.scorecard.slice(0, 2);
      expect(done(fresh.match.sims[i]!)).toEqual(done(live[i]!));
    }
    expect(fresh.desyncs).toBe(0);
  });

  it("lets a salon screen play every seat, concede a forfeited one and rebuild from the log", () => {
    const screen = createLockstep(createMatch(R, NEON_CITY, 2, { reducedMotion: false }), "all");
    const log: LogEntry[] = [];
    let frames = 0;
    while (!screen.match.finished) {
      if (++frames > 200_000) throw new Error("stuck");
      screen.advance(2, 240);
      const sim = screen.match.sim;
      if (sim.phase !== "aiming" || screen.match.finished) continue;
      if (screen.match.hole === 1 && !log.some((e) => e.type === "forfeit")) {
        const entry: LogEntry = { type: "forfeit", seat: 1 };
        log.push(entry);
        screen.push(entry);
        continue;
      }
      const seat = screen.match.active;
      const b = sim.physics.ball.translation();
      const cup = sim.cup();
      const d = Math.hypot(cup.x - b.x, cup.z - b.z);
      const speed = Math.min(8, Math.max(0.35, d * 0.9));
      const shot = screen.shoot(((cup.x - b.x) / d) * speed, ((cup.z - b.z) / d) * speed);
      if (!shot) continue;
      const entry: LogEntry = { type: "shot", seat, ...shot };
      log.push(entry);
      screen.push(entry);
    }
    expect(cards(screen)[1]!.slice(1)).toEqual(NEON_CITY.holes.slice(1).map((h) => h.par + 4));
    const fresh = createLockstep(createMatch(R, NEON_CITY, 2, { reducedMotion: false }), "all");
    for (const e of log) fresh.push(e);
    fresh.advance(10_000_000, 10_000_000);
    expect(cards(fresh)).toEqual(cards(screen));
    expect(screen.desyncs + fresh.desyncs).toBe(0);
  });
});
