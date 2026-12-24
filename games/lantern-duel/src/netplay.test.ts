import { describe, expect, it } from "vitest";
import { INPUT_DELAY, Lockstep, NetLink, stateHash } from "./netplay";
import { createMatch, stepMatch, type Match } from "./sim";

/** Générateur pseudo-aléatoire reproductible. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

type Packet = { at: number; deliver(): void };

/** Deux clients reliés par un réseau à latence variable (ordre conservé dans chaque sens, comme TCP). */
function pair(seed: number, maxLag: number) {
  const rand = rng(seed);
  let tick = 0;
  const wires: [Packet[], Packet[]] = [[], []];
  const lastAt = [0, 0];
  const clients = ([0, 1] as const).map((seat) => {
    const match = createMatch("tetsu", "hana");
    const hashes: number[] = [];
    const link: NetLink = new NetLink(seat, {
      inputs: (from, masks) => {
        const copy = masks.slice();
        lastAt[seat] = Math.max(lastAt[seat]!, tick + Math.floor(rand() * maxLag));
        wires[seat].push({ at: lastAt[seat]!, deliver: () => peers[1 - seat]!.link.receive(seat, from, copy) });
      },
      hash: () => {},
      desync: () => {},
    });
    return { seat, match, link, lockstep: new Lockstep(link), hashes };
  });
  const peers = clients;
  const press = () => (rand() < 0.3 ? Math.floor(rand() * 512) : 0);
  const step = (c: (typeof clients)[number], m: Match) => {
    const inputs = c.lockstep.next(press);
    if (!inputs) return false;
    stepMatch(m, inputs);
    c.hashes.push(stateHash(m));
    return true;
  };
  return {
    clients,
    run(ticks: number) {
      for (; tick < ticks; tick++) {
        for (const w of wires) while (w.length && w[0]!.at <= tick) w.shift()!.deliver();
        for (const c of clients) {
          step(c, c.match);
          while (c.lockstep.behind() && step(c, c.match));
        }
      }
    },
  };
}

describe("netplay", () => {
  it("keeps both clients on the exact same fight despite network lag", () => {
    const { clients, run } = pair(7, 9);
    run(3000);
    const [a, b] = clients;
    const n = Math.min(a!.hashes.length, b!.hashes.length);
    expect(n).toBeGreaterThan(1500);
    expect(a!.hashes.slice(0, n)).toEqual(b!.hashes.slice(0, n));
    // Les entrées ont bien fait bouger le combat.
    expect(new Set(a!.hashes).size).toBeGreaterThan(500);
  });

  it("resumes a fight from the server log after a reconnection", () => {
    const { clients, run } = pair(3, 4);
    run(600);
    const [a, b] = clients;
    const fresh = new NetLink(0, { inputs: () => {}, hash: () => {}, desync: () => {} }, [a!.link.inputs[0].slice(), b!.link.inputs[1].slice()]);
    const lockstep = new Lockstep(fresh);
    const match = createMatch("tetsu", "hana");
    let steps = 0;
    while (lockstep.behind()) {
      stepMatch(match, lockstep.next(() => 0)!);
      steps++;
    }
    expect(steps).toBeGreaterThan(500);
    expect(stateHash(match)).toBe(a!.hashes[steps - 1]);
  });

  it("starts with empty delay frames and ignores duplicated packets", () => {
    const sent: [number, number[]][] = [];
    const link = new NetLink(1, { inputs: (from, masks) => sent.push([from, masks.slice()]), hash: () => {}, desync: () => {} });
    expect(sent.flatMap(([, m]) => m)).toEqual(Array(INPUT_DELAY).fill(0));
    expect(sent[0]![0]).toBe(0);
    expect(link.receive(0, 0, [1, 2])).toBe(true);
    expect(link.receive(0, 1, [2, 3])).toBe(true);
    expect(link.receive(0, 5, [9])).toBe(false);
    expect(link.inputs[0]).toEqual([1, 2, 3]);
  });

  it("reports a desync when the two fingerprints differ", () => {
    let desync = 0;
    const link = new NetLink(0, { inputs: () => {}, hash: () => {}, desync: () => desync++ });
    link.hash(120, 42);
    link.receiveHash(120, 42);
    expect(desync).toBe(0);
    link.receiveHash(240, 7);
    link.hash(240, 8);
    expect(desync).toBe(1);
  });
});
