import { DUEL_MASK_MAX } from "@nexus/shared-types";
import { describe, expect, it } from "vitest";
import { cpuInput, createCpu, dummyInput } from "./ai";
import { FIGHTER_IDS, FIGHTERS, type FighterId } from "./fighters";
import { Btn, EX_COST, FPS, GUARD_MAX, INTRO_FIRST, METER_MAX, TAUNT_FRAMES, ROUND_SECONDS, STUN_MAX, createMatch, stepMatch, type Match, type MatchEvent } from "./sim";

const fight = (p1: FighterId = "tetsu", p2: FighterId = "brann") => {
  const m = createMatch(p1, p2);
  run(m, () => [0, 0], INTRO_FIRST + 30);
  expect(m.phase).toBe("fight");
  return m;
};

function run(m: Match, inputs: (frame: number) => [number, number], frames: number): MatchEvent[] {
  const events: MatchEvent[] = [];
  for (let k = 0; k < frames; k++) events.push(...stepMatch(m, inputs(k)));
  return events;
}

const tap = (btn: number) => (k: number) => (k === 0 ? btn : 0);

describe("duel", () => {
  it("fits every input in what the online relay accepts", () => {
    expect(Object.values(Btn).reduce((a, b) => a | b, 0)).toBeLessThanOrEqual(DUEL_MASK_MAX);
  });

  it("lands a light attack in range and whiffs out of range", () => {
    const m = fight();
    m.f[1].x = m.f[0].x + 1.2;
    const before = m.f[1].hp;
    const ev = run(m, (k) => [tap(Btn.light)(k), 0], 30);
    expect(ev.some((e) => e.type === "hit" && !e.blocked)).toBe(true);
    expect(m.f[1].hp).toBe(before - FIGHTERS.tetsu.moves.light.damage);

    const far = fight();
    far.f[1].x = far.f[0].x + 3;
    expect(run(far, (k) => [tap(Btn.light)(k), 0], 30).some((e) => e.type === "hit")).toBe(false);
  });

  it("blocks when holding back, taking only chip damage", () => {
    const m = fight();
    m.f[1].x = m.f[0].x + 1.2;
    const before = m.f[1].hp;
    const ev = run(m, (k) => [tap(Btn.heavy)(k), Btn.right], 40);
    const hit = ev.find((e) => e.type === "hit");
    expect(hit).toMatchObject({ blocked: true });
    expect(before - m.f[1].hp).toBeLessThan(FIGHTERS.tetsu.moves.heavy.damage * 0.2);
  });

  it("cancels a light attack into a special when it connects", () => {
    const m = fight("kaede", "brann");
    m.f[1].x = m.f[0].x + 1;
    const ev = run(m, (k) => [k === 0 ? Btn.light : k === 8 ? Btn.special : 0, 0], 60);
    const hits = ev.filter((e) => e.type === "hit");
    expect(hits.length).toBeGreaterThanOrEqual(2);
    expect(hits.at(-1)).toMatchObject({ combo: 2 });
  });

  it("fires projectiles that cross the arena, can be jumped and cancel each other", () => {
    const m = fight("telimia", "brann");
    m.f[1].x = 5;
    const before = m.f[1].hp;
    run(m, (k) => [tap(Btn.special)(k), 0], 120);
    expect(m.f[1].hp).toBeLessThan(before);

    const duel = fight("telimia", "sora");
    duel.f[0].x = -5;
    duel.f[1].x = 5;
    const ev = run(duel, (k) => [k === 0 ? Btn.special : 0, k === 6 ? Btn.special : 0], 120);
    expect(ev.some((e) => e.type === "clash")).toBe(true);
    expect(duel.f[0].hp).toBe(FIGHTERS.telimia.health);
    expect(duel.f[1].hp).toBe(FIGHTERS.sora.health);
  });

  it("spends a full meter on a super", () => {
    const m = fight();
    m.f[0].meter = METER_MAX;
    m.f[1].x = m.f[0].x + 1.2;
    const before = m.f[1].hp;
    run(m, (k) => [k === 0 ? Btn.super : 0, 0], 90);
    expect(m.f[0].meter).toBeLessThan(METER_MAX / 2);
    expect(before - m.f[1].hp).toBeGreaterThan(FIGHTERS.tetsu.moves.heavy.damage * 1.5);
  });

  it("knocks out, then plays the next round and ends after two won rounds", () => {
    const m = fight();
    m.f[1].hp = 1;
    m.f[1].x = m.f[0].x + 1.2;
    let ev = run(m, (k) => [tap(Btn.light)(k), 0], 40);
    expect(ev.find((e) => e.type === "ko")).toMatchObject({ loser: 1, timeout: false });
    ev = run(m, () => [0, 0], 300);
    expect(m.round).toBe(2);
    expect(m.f[0].rounds).toBe(1);
    expect(m.f[1].hp).toBe(FIGHTERS.brann.health);
    run(m, () => [0, 0], 100);
    m.f[1].hp = 1;
    m.f[1].x = m.f[0].x + 1.2;
    ev = run(m, (k) => [tap(Btn.light)(k), 0], 300);
    expect(ev.find((e) => e.type === "match")).toMatchObject({ winner: 0 });
    expect(m.phase).toBe("over");
  });

  it("keeps fighters apart even when one is pinned against a wall", () => {
    const m = fight("kaede", "tetsu");
    m.f[0].x = -6.5;
    m.f[1].x = -5;
    run(m, () => [Btn.left, Btn.left], 240);
    expect(m.f[0].x).toBeGreaterThanOrEqual(-7);
    expect(m.f[1].x - m.f[0].x).toBeGreaterThan(0.85);
  });

  it("decides a timeout on remaining health", () => {
    const m = fight();
    m.f[0].hp -= 100;
    const ev = run(m, () => [0, 0], ROUND_SECONDS * FPS + 5);
    expect(ev.find((e) => e.type === "ko")).toMatchObject({ loser: 0, timeout: true });
  });

  it("plays identical CPU matches for the same seeds, and the hard CPU beats an idle dummy", () => {
    const play = (seed: number) => {
      const m = createMatch("sora", "kaede");
      const a = createCpu("normal", seed);
      const b = createCpu("hard", seed + 1);
      for (let k = 0; k < 60 * 60 * 8 && m.phase !== "over"; k++) stepMatch(m, [cpuInput(m, 0, a), cpuInput(m, 1, b)]);
      return { winner: m.winner, frame: m.frame, hp: m.f.map((f) => f.hp) };
    };
    expect(play(7)).toEqual(play(7));
    for (const id of FIGHTER_IDS) {
      const m = createMatch("tetsu", id);
      const cpu = createCpu("hard", 3);
      for (let k = 0; k < 60 * 60 * 8 && m.phase !== "over"; k++) stepMatch(m, [0, cpuInput(m, 1, cpu)]);
      expect(m.winner, id).toBe(1);
    }
  });

  it("déclenche les techniques avec avant + spéciale et bas + spéciale", () => {
    const m = fight("tetsu", "brann");
    m.f[1].x = m.f[0].x + 5;
    const ev = run(m, (k) => [k < 3 ? Btn.right | (k === 0 ? Btn.special : 0) : 0, 0], 60);
    expect(ev.some((e) => e.type === "attack" && e.move === "tech")).toBe(true);
    expect(ev.some((e) => e.type === "projectile" && e.move === "tech")).toBe(true);

    const r = fight("tetsu", "brann");
    r.f[1].x = r.f[0].x + 1;
    let peak = 0;
    const evr = run(r, (k) => {
      peak = Math.max(peak, r.f[0].y);
      return [k < 3 ? Btn.down | (k === 0 ? Btn.special : 0) : 0, 0];
    }, 50);
    expect(evr.some((e) => e.type === "attack" && e.move === "rise")).toBe(true);
    expect(peak).toBeGreaterThan(0.8);
    expect(evr.some((e) => e.type === "hit" && !e.blocked)).toBe(true);
  });

  it("une onde au sol passe sous un adversaire en l'air", () => {
    const m = fight("telimia", "tetsu");
    m.f[1].x = m.f[0].x + 4;
    const ev = run(m, (k) => [k === 0 ? Btn.special : 0, k === 32 ? Btn.up : 0], 70);
    expect(ev.some((e) => e.type === "projectile" && e.move === "special")).toBe(true);
    expect(ev.some((e) => e.type === "hit" && e.who === 0)).toBe(false);
  });

  it("enchaîne coups rapides, coup fort, technique puis furie", () => {
    const m = fight("tetsu", "brann");
    m.f[1].x = m.f[0].x + 1;
    m.f[0].meter = METER_MAX;
    // Chaque bouton est appuyé dès que le coup précédent a porté.
    const plan = [Btn.light, Btn.light, Btn.light, Btn.heavy, Btn.right | Btn.special, Btn.light | Btn.heavy];
    let step = 0;
    let wait = 0;
    const moves: string[] = [];
    const ev = run(m, () => {
      const f = m.f[0];
      if (step < plan.length && (step === 0 || (f.connected && f.chain === step - 1)) && wait-- <= 0) {
        wait = 2;
        return [plan[step++]!, 0];
      }
      return [step === 5 ? Btn.right : 0, 0];
    }, 260);
    for (const e of ev) if (e.type === "attack" && e.who === 0) moves.push(e.move);
    expect(moves).toEqual(["light", "light", "light", "heavy", "tech", "super"]);
    const hits = ev.filter((e) => e.type === "hit" && e.who === 0 && !e.blocked);
    expect(Math.max(...hits.map((e) => (e.type === "hit" ? e.combo : 0)))).toBeGreaterThanOrEqual(5);
  });

  it("ne chaîne pas plus de trois coups rapides et n'annule pas un coup dans le vide", () => {
    const m = fight("tetsu", "brann");
    m.f[1].x = m.f[0].x + 4;
    const ev = run(m, (k) => [k === 0 ? Btn.light : k === 8 ? Btn.heavy : 0, 0], 40);
    expect(ev.filter((e) => e.type === "attack" && e.who === 0).map((e) => e.type === "attack" && e.move)).toEqual(["light"]);
  });

  it("reconnaît le quart de cercle avant et la manipulation du dragon", () => {
    const qcf = fight("tetsu", "brann");
    qcf.f[1].x = qcf.f[0].x + 5;
    const seq = [Btn.down, Btn.down, Btn.down | Btn.right, Btn.down | Btn.right, Btn.right, Btn.right | Btn.special];
    const ev = run(qcf, (k) => [seq[k] ?? 0, 0], 40);
    expect(ev.find((e) => e.type === "attack")).toMatchObject({ move: "tech" });

    const dp = fight("tetsu", "brann");
    dp.f[1].x = dp.f[0].x + 1;
    const seq2 = [Btn.right, Btn.right, 0, Btn.down, Btn.down, Btn.down | Btn.right, Btn.down | Btn.right | Btn.special];
    const ev2 = run(dp, (k) => [seq2[k] ?? 0, 0], 40);
    expect(ev2.find((e) => e.type === "attack")).toMatchObject({ move: "rise" });

    // Marcher vers l'avant puis faire un quart de cercle reste une technique, pas le dragon.
    const walk = fight("tetsu", "brann");
    walk.f[1].x = walk.f[0].x + 6;
    const seq3 = [...Array(20).fill(Btn.right), Btn.down, Btn.down | Btn.right, Btn.right | Btn.special];
    const ev3 = run(walk, (k) => [seq3[k] ?? 0, 0], 40);
    expect(ev3.find((e) => e.type === "attack")).toMatchObject({ move: "tech" });
  });

  it("quart de cercle arrière ou arrière + spéciale : la technique du revers ; avant + fort : le coup de commande", () => {
    const qcb = fight("tetsu", "brann");
    qcb.f[1].x = qcb.f[0].x + 5;
    const seq = [Btn.down, Btn.down, Btn.down | Btn.left, Btn.down | Btn.left, Btn.left, Btn.left | Btn.special];
    expect(run(qcb, (k) => [seq[k] ?? 0, 0], 40).find((e) => e.type === "attack")).toMatchObject({ move: "rev" });

    const back = fight("tetsu", "brann");
    back.f[1].x = back.f[0].x + 5;
    expect(run(back, (k) => [k === 0 ? Btn.left | Btn.special : 0, 0], 20).find((e) => e.type === "attack")).toMatchObject({ move: "rev" });

    const cmd = fight("tetsu", "brann");
    cmd.f[1].x = cmd.f[0].x + 5;
    expect(run(cmd, (k) => [k < 3 ? Btn.right : k === 3 ? Btn.right | Btn.heavy : 0, 0], 20).find((e) => e.type === "attack")).toMatchObject({ move: "command" });
    expect(FIGHTERS.tetsu.moves.command.level).toBe("high");
  });

  it("spéciale + fort renforce la technique contre un quart de jauge, sinon reste ordinaire", () => {
    const ex = fight("tetsu", "brann");
    ex.f[1].x = ex.f[0].x + 5;
    ex.f[0].meter = 400;
    const ev = run(ex, (k) => [k === 0 ? Btn.right | Btn.special | Btn.heavy : 0, 0], 20);
    expect(ev.find((e) => e.type === "attack")).toMatchObject({ move: "exTech" });
    expect(ex.f[0].meter).toBeLessThanOrEqual(400 - EX_COST + 20);

    const poor = fight("tetsu", "brann");
    poor.f[1].x = poor.f[0].x + 5;
    poor.f[0].meter = EX_COST - 1;
    expect(run(poor, (k) => [k === 0 ? Btn.right | Btn.special | Btn.heavy : 0, 0], 20).find((e) => e.type === "attack")).toMatchObject({ move: "tech" });
  });

  it("chaque combattant a une technique du revers et un coup de commande, et leurs versions renforcées sont plus fortes", () => {
    for (const id of FIGHTER_IDS) {
      const mv = FIGHTERS[id].moves;
      expect(mv.rev.name, id).toBeTruthy();
      expect(mv.command.name, id).toBeTruthy();
      for (const [base, ex] of [["special", "exSpecial"], ["tech", "exTech"], ["rise", "exRise"], ["rev", "exRev"]] as const) {
        expect(mv[ex].damage, `${id} ${ex}`).toBeGreaterThan(mv[base].damage);
        expect(mv[ex].startup, `${id} ${ex}`).toBeLessThanOrEqual(mv[base].startup);
      }
    }
    const names = FIGHTER_IDS.flatMap((id) => [FIGHTERS[id].moves.rev.name, FIGHTERS[id].moves.command.name]);
    expect(new Set(names).size).toBe(names.length);
  });

  it("un tir renforcé traverse un tir ordinaire", () => {
    const m = fight("tetsu", "sora");
    m.f[1].x = m.f[0].x + 7;
    m.f[0].meter = METER_MAX / 2;
    const ev = run(m, (k) => [k === 0 ? Btn.right | Btn.special | Btn.heavy : 0, k === 0 ? Btn.special : 0], 60);
    expect(ev.some((e) => e.type === "clash")).toBe(true);
    expect(m.projectiles.some((p) => p.owner === 0) || ev.some((e) => e.type === "hit" && e.who === 0)).toBe(true);
  });

  it("esquive sur un double appui, mais pas en marchant", () => {
    const m = fight();
    m.f[1].x = 6;
    run(m, (k) => [k === 0 || k === 4 ? Btn.right : 0, 0], 6);
    expect(m.f[0].state).toBe("dodge");

    const w = fight();
    w.f[1].x = 6;
    run(w, () => [Btn.right, 0], 30);
    expect(w.f[0].state).toBe("walk");

    // Bas + arrière : garde basse, plus une esquive.
    const b = fight();
    run(b, (k) => [k === 0 ? Btn.down : Btn.down | Btn.left, 0], 3);
    expect(b.f[0].state).toBe("crouch");
    expect(b.f[0].vx).toBe(0);
  });

  it("la touche de garde protège sur place et esquive avec une direction", () => {
    const m = fight();
    m.f[1].x = m.f[0].x + 1.2;
    const x = m.f[1].x;
    const ev = run(m, (k) => [k === 0 ? Btn.heavy : 0, Btn.guard], 40);
    expect(ev.find((e) => e.type === "hit")).toMatchObject({ blocked: true });
    expect(m.f[1].x).toBeGreaterThan(x);

    const d = fight();
    d.f[1].x = 6;
    run(d, (k) => [k === 0 ? Btn.guard : Btn.guard | Btn.right, 0], 3);
    expect(d.f[0].state).toBe("dodge");
    expect(d.f[0].vx).toBeGreaterThan(0);

    const b = fight();
    run(b, () => [Btn.guard | Btn.left, 0], 3);
    expect(b.f[0].state).toBe("dodge");
    expect(b.f[0].vx).toBeLessThan(0);
  });

  it("un coup qui interrompt une attaque est un contre, plus fort", () => {
    const m = fight("tetsu", "brann");
    m.f[1].x = m.f[0].x + 1.2;
    // Brann lance son coup fort (18 images de mise en route) ; Tetsu le coupe d'un coup rapide.
    const ev = run(m, (k) => [k === 4 ? Btn.light : 0, k === 0 ? Btn.heavy : 0], 30);
    const hit = ev.find((e) => e.type === "hit" && e.who === 0);
    expect(hit).toMatchObject({ counter: true, damage: Math.round(FIGHTERS.tetsu.moves.light.damage * 1.2) });
  });

  it("jongle un adversaire projeté en l'air, deux fois au plus", () => {
    const m = fight("tetsu", "brann");
    const v = m.f[1];
    v.x = m.f[0].x + 1;
    Object.assign(v, { state: "knockdown", y: 1.5, vy: 2, stun: 50 });
    let hits = 0;
    for (let k = 0; k < 6; k++) {
      Object.assign(v, { y: 1.5, vy: 2, state: "knockdown", invuln: 0 });
      Object.assign(m.f[0], { state: "idle", move: null, t: 0 });
      hits += run(m, (j) => [j === 0 ? Btn.light : 0, 0], 12).filter((e) => e.type === "hit").length;
    }
    expect(hits).toBe(2);
  });

  it("entraînement : ni chrono ni K.-O., jauge pleine et santé rendue au calme", () => {
    const m = createMatch("tetsu", "brann", true);
    run(m, () => [0, 0], 120);
    const timer = m.timer;
    m.f[1].x = m.f[0].x + 1.2;
    m.f[1].hp = 10;
    const ev = run(m, (k) => [k % 20 === 0 ? Btn.heavy : 0, 0], 60);
    expect(ev.some((e) => e.type === "hit" && !e.blocked)).toBe(true);
    expect(ev.some((e) => e.type === "ko")).toBe(false);
    expect(m.f[1].hp).toBeGreaterThanOrEqual(1);
    expect(m.f[0].meter).toBe(METER_MAX);
    expect(m.timer).toBe(timer);
    run(m, () => [0, 0], 150);
    expect(m.phase).toBe("fight");
    expect(m.f[1].hp).toBe(FIGHTERS.brann.health);
  });

  it("chaque combattant a ses deux techniques", () => {
    for (const id of FIGHTER_IDS) {
      expect(FIGHTERS[id].moves.tech.name).toBeTruthy();
      expect(FIGHTERS[id].moves.rise.name).toBeTruthy();
    }
  });
});

describe("fondamentaux", () => {
  const close = (p1: FighterId = "tetsu", p2: FighterId = "brann") => {
    const m = fight(p1, p2);
    m.f[1].x = m.f[0].x + 1.2;
    return m;
  };

  it("rapide + fort à distance avec la jauge pleine déclenche la furie", () => {
    const m = fight();
    m.f[0].meter = METER_MAX;
    m.f[1].x = m.f[0].x + 1.6;
    const ev = run(m, (k) => [k === 0 ? Btn.light | Btn.heavy : 0, 0], 4);
    expect(ev).toContainEqual({ type: "attack", who: 0, move: "super" });
  });

  it("un coup bas passe la garde debout, pas la garde basse", () => {
    const m = close();
    const ev = run(m, (k) => [k === 0 ? Btn.down | Btn.light : 0, Btn.right], 30);
    expect(ev.find((e) => e.type === "hit")).toMatchObject({ blocked: false });

    const g = close();
    const ev2 = run(g, (k) => [k === 0 ? Btn.down | Btn.light : 0, Btn.right | Btn.down], 30);
    expect(ev2.find((e) => e.type === "hit")).toMatchObject({ blocked: true });
  });

  it("une attaque sautée passe la garde basse, pas la garde debout", () => {
    const jumpIn = (guard: number) => {
      const m = close();
      m.f[1].x = m.f[0].x + 2.2;
      const ev = run(m, (k) => [k === 0 ? Btn.up | Btn.right : k === 18 ? Btn.heavy : 0, guard], 60);
      return ev.find((e) => e.type === "hit");
    };
    expect(jumpIn(Btn.right | Btn.down)).toMatchObject({ blocked: false });
    expect(jumpIn(Btn.right)).toMatchObject({ blocked: true });
  });

  it("le balayage met au sol", () => {
    const m = close();
    run(m, (k) => [k === 0 ? Btn.down | Btn.heavy : 0, 0], 30);
    expect(m.f[1].state).toBe("knockdown");
  });

  it("un projectile haut passe au-dessus d'un adversaire accroupi", () => {
    const m = fight("vesna", "brann");
    m.f[1].x = 4;
    const before = m.f[1].hp;
    run(m, (k) => [k === 0 ? Btn.tech : 0, Btn.down], 90);
    expect(m.f[1].hp).toBe(before);
  });

  it("la projection est imparable, met au sol, et se fait en arrière de l'autre côté", () => {
    const m = close();
    const before = m.f[1].hp;
    // En garde : la projection passe quand même.
    const ev = run(m, (k) => [k === 0 ? Btn.light | Btn.heavy : 0, Btn.guard], 60);
    expect(ev).toContainEqual({ type: "grab", who: 0 });
    expect(m.f[1].hp).toBeLessThan(before);
    expect(m.f[1].state).toBe("knockdown");
    expect(m.f[1].x).toBeGreaterThan(m.f[0].x);

    const back = close();
    run(back, (k) => [k === 0 ? Btn.left | Btn.light | Btn.heavy : 0, 0], 40);
    expect(back.f[1].x).toBeLessThan(back.f[0].x);
  });

  it("rapide + fort dès la saisie dégage la projection, sans dégâts", () => {
    const m = close();
    const before = m.f[1].hp;
    const ev = run(m, (k) => [k === 0 ? Btn.light | Btn.heavy : 0, k === 8 ? Btn.light | Btn.heavy : 0], 50);
    expect(ev.some((e) => e.type === "tech")).toBe(true);
    expect(m.f[1].hp).toBe(before);

    const late = close();
    const ev2 = run(late, (k) => [k === 0 ? Btn.light | Btn.heavy : 0, k === 25 ? Btn.light | Btn.heavy : 0], 50);
    expect(ev2.some((e) => e.type === "tech")).toBe(false);
  });

  it("on ne projette pas un adversaire qui sort d'une garde", () => {
    const m = close();
    let k = 0;
    while (m.f[1].state !== "block" && k < 20) stepMatch(m, [k++ === 0 ? Btn.light : 0, Btn.guard]);
    expect(m.f[1].state).toBe("block");
    k = 0;
    while (m.f[1].state === "block" && k++ < 60) stepMatch(m, [0, Btn.guard]);
    expect(m.f[1].throwProtect).toBeGreaterThan(0);

    const p = close();
    p.f[1].throwProtect = 6;
    expect(run(p, (k) => [k === 0 ? Btn.light | Btn.heavy : 0, 0], 10).some((e) => e.type === "grab")).toBe(false);
  });
});

describe("étourdissement et garde", () => {
  const close = () => {
    const m = fight();
    m.f[1].x = m.f[0].x + 1.2;
    return m;
  };
  /** Coup fort répété au contact, l'adversaire replacé à chaque fois. */
  const pummel = (m: Match, frames: number, guard = 0) =>
    run(
      m,
      (k) => {
        m.f[1].x = m.f[0].x + 1.2;
        m.f[1].hp = m.f[1].def.health;
        return [k % 40 === 0 ? Btn.heavy : 0, guard];
      },
      frames,
    );

  it("les coups nets remplissent la jauge : pleine, l'adversaire titube puis se reprend, jauge vidée", () => {
    const m = close();
    const events = pummel(m, 1200);
    const dizzy = events.findIndex((e) => e.type === "dizzy");
    expect(dizzy).toBeGreaterThan(-1);
    expect(events[dizzy]).toMatchObject({ who: 1 });
    // Plus personne ne frappe : l'étourdissement passe et la jauge repart de zéro.
    run(m, () => [0, 0], 200);
    expect(m.f[1].state).not.toBe("dizzy");
    expect(m.f[1].dizzy).toBeLessThan(STUN_MAX);
  });

  it("marteler les touches écourte l'étourdissement, sans descendre sous le minimum", () => {
    const still = close();
    still.f[1].dizzy = STUN_MAX - 1;
    run(still, (k) => [k === 0 ? Btn.heavy : 0, 0], 30);
    expect(still.f[1].state).toBe("dizzy");
    let calm = 0;
    while (still.f[1].state === "dizzy") calm += (stepMatch(still, [0, 0]), 1);
    const mash = close();
    mash.f[1].dizzy = STUN_MAX - 1;
    run(mash, (k) => [k === 0 ? Btn.heavy : 0, 0], 30);
    let mashed = 0;
    while (mash.f[1].state === "dizzy") mashed += (stepMatch(mash, [0, mashed % 2 ? Btn.light : 0]), 1);
    expect(mashed).toBeLessThan(calm);
    expect(mashed).toBeGreaterThan(20);
  });

  it("toucher un adversaire étourdi le réveille et ne le réétourdit pas dans le même enchaînement", () => {
    const m = close();
    m.f[1].dizzy = STUN_MAX - 1;
    run(m, (k) => [k === 0 ? Btn.heavy : 0, 0], 45);
    expect(m.f[1].state).toBe("dizzy");
    // L'étourdi a titubé en arrière : l'attaquant revient au contact.
    m.f[1].x = m.f[0].x + 1.2;
    const events = run(m, (k) => [k === 0 ? Btn.heavy : 0, 0], 30);
    expect(events.some((e) => e.type === "hit" && !e.blocked)).toBe(true);
    expect(m.f[1].state).toBe("hit");
    expect(m.f[1].dizzy).toBe(0);
  });

  it("sans coup encaissé, la jauge d'étourdissement retombe", () => {
    const m = close();
    m.f[1].dizzy = 500;
    run(m, () => [0, 0], 200);
    expect(m.f[1].dizzy).toBeLessThan(500);
  });

  it("parer use la garde ; vide, elle se brise et l'adversaire reste ouvert, puis elle revient pleine", () => {
    const m = close();
    const events = pummel(m, 1600, Btn.guard);
    const broke = events.find((e) => e.type === "guardBreak");
    expect(broke).toMatchObject({ who: 1 });
    expect(m.f[1].guard).toBeGreaterThan(0);
    const g = close();
    g.f[1].guard = 10;
    // Laisse l'attaquant finir son coup fort.
    run(g, (k) => [k === 0 ? Btn.heavy : 0, Btn.guard], 45);
    expect(g.f[1].state).toBe("broken");
    expect(g.f[1].guard).toBe(GUARD_MAX);
    // Ouvert : le coup suivant porte malgré la garde tenue.
    g.f[1].x = g.f[0].x + 1.2;
    const after = run(g, (k) => [k === 0 ? Btn.light : 0, Btn.guard], 20);
    expect(after.some((e) => e.type === "hit" && !e.blocked)).toBe(true);
  });

  it("sans parer, la garde se reforme", () => {
    const m = close();
    m.f[1].guard = 300;
    run(m, () => [0, 0], 200);
    expect(m.f[1].guard).toBeGreaterThan(300);
  });

  it("l'ordinateur étourdi martèle et finit par se reprendre", () => {
    const m = close();
    m.f[1].dizzy = STUN_MAX - 1;
    run(m, (k) => [k === 0 ? Btn.heavy : 0, 0], 30);
    expect(m.f[1].state).toBe("dizzy");
    const cpu = createCpu("hard", 3);
    run(m, () => [0, cpuInput(m, 1, cpu)], 200);
    expect(m.f[1].state).not.toBe("dizzy");
  });
});

describe("fins de manche et données d'image", () => {
  it("une manche gagnée sans perdre de santé est un parfait ; la suivante, décisive, est annoncée", () => {
    const m = fight();
    m.f[1].hp = 1;
    m.f[1].x = m.f[0].x + 1.2;
    const events = run(m, (k) => [k === 0 ? Btn.heavy : 0, 0], 400);
    expect(events.find((e) => e.type === "ko")).toMatchObject({ how: "perfect", loser: 1 });
    expect(m.results).toEqual([{ winner: 0, how: "perfect", life: 1, time: expect.any(Number) }]);
    // 1 – 0 : la deuxième manche n'est pas encore décisive.
    expect(events.find((e) => e.type === "round" && e.round === 2)).toMatchObject({ final: false });
    m.f[0].rounds = 1;
    m.f[1].rounds = 1;
    m.phase = "ko";
    m.phaseT = 1;
    expect(run(m, () => [0, 0], 2).find((e) => e.type === "round")).toMatchObject({ final: true });
  });

  it("achevé par la furie, au K.-O. ordinaire, au temps et en double K.-O.", () => {
    const sup = fight();
    sup.f[0].hp = 500;
    sup.f[1].hp = 1;
    sup.f[0].meter = METER_MAX;
    sup.f[1].x = sup.f[0].x + 1.2;
    expect(run(sup, (k) => [k === 0 ? Btn.super : 0, 0], 300).find((e) => e.type === "ko")).toMatchObject({ how: "super" });
    const ko = fight();
    ko.f[0].hp = 500;
    ko.f[1].hp = 1;
    ko.f[1].x = ko.f[0].x + 1.2;
    expect(run(ko, (k) => [k === 0 ? Btn.heavy : 0, 0], 300).find((e) => e.type === "ko")).toMatchObject({ how: "ko" });
    expect(ko.results.at(-1)!.time).toBeGreaterThan(90);
    const time = fight();
    time.f[1].hp = 100;
    time.f[0].hp = 200;
    time.timer = 2;
    expect(run(time, () => [0, 0], 5).find((e) => e.type === "ko")).toMatchObject({ how: "time", loser: 1 });
    expect(time.results.at(-1)).toMatchObject({ time: 0, life: 200 / time.f[0].def.health });
    const draw = fight();
    draw.f[0].hp = 0;
    draw.f[1].hp = 0;
    expect(run(draw, () => [0, 0], 2).find((e) => e.type === "ko")).toMatchObject({ how: "draw", loser: null });
  });

  it("chaque coup qui porte donne sa mise en route et son avantage : positif en touche, négatif paré pour un coup fort", () => {
    const hit = fight();
    hit.f[1].x = hit.f[0].x + 1.2;
    const onHit = run(hit, (k) => [k === 0 ? Btn.light : 0, 0], 40).find((e) => e.type === "frames");
    expect(onHit).toMatchObject({ who: 0, move: "light", startup: FIGHTERS.tetsu.moves.light.startup, blocked: false });
    expect(onHit?.type === "frames" && onHit.advantage).toBeGreaterThan(0);
    const block = fight();
    block.f[1].x = block.f[0].x + 1.2;
    const onBlock = run(block, (k) => [k === 0 ? Btn.heavy : 0, Btn.guard], 60).find((e) => e.type === "frames");
    expect(onBlock).toMatchObject({ blocked: true });
    expect(onBlock?.type === "frames" && onBlock.advantage).toBeLessThan(0);
    const sweep = fight();
    sweep.f[1].x = sweep.f[0].x + 1.2;
    expect(run(sweep, (k) => [k === 0 ? Btn.down | Btn.heavy : Btn.down, 0], 60).find((e) => e.type === "frames")).toMatchObject({ note: "knockdown", advantage: null });
  });

  it("le partenaire d'entraînement tient une garde basse, ou change de garde au fil du temps", () => {
    const m = fight();
    expect(dummyInput(m, "low")).toBe(Btn.guard | Btn.down);
    const seen = new Set<number>();
    for (let k = 0; k < 900; k++) {
      m.frame = k;
      seen.add(dummyInput(m, "mixed"));
    }
    expect(seen).toEqual(new Set([Btn.guard, Btn.guard | Btn.down]));
  });
});

describe("coups propres", () => {
  const facing = (p1: FighterId, p2: FighterId, gap: number) => {
    const m = fight(p1, p2);
    m.f[1].x = m.f[0].x + gap;
    return m;
  };

  it("la saisie magnétique de Shin traverse la garde, ne se dégage pas et compte comme sa technique", () => {
    const m = facing("shin", "brann", 2);
    const before = m.f[1].hp;
    const ev = run(m, (k) => [k === 0 ? Btn.tech : 0, k === 12 ? Btn.light | Btn.heavy : Btn.guard], 90);
    expect(ev).toContainEqual({ type: "grab", who: 0 });
    expect(ev.some((e) => e.type === "tech")).toBe(false);
    expect(m.f[1].hp).toBeLessThan(before);
    expect(ev.find((e) => e.type === "frames")).toMatchObject({ move: "tech" });
  });

  it("les ronces de Telimia se parent accroupi, pas debout", () => {
    const stand = facing("telimia", "brann", 4);
    const hp = stand.f[1].hp;
    const hit = run(stand, (k) => [k === 0 ? Btn.special : 0, Btn.guard], 120);
    expect(hit.some((e) => e.type === "hit" && !e.blocked)).toBe(true);
    expect(stand.f[1].hp).toBeLessThan(hp);

    const crouch = facing("telimia", "brann", 4);
    const ev = run(crouch, (k) => [k === 0 ? Btn.special : 0, Btn.guard | Btn.down], 120);
    expect(ev.some((e) => e.type === "hit" && e.blocked)).toBe(true);
    // Seule l'usure de garde entame la santé.
    expect(hp - crouch.f[1].hp).toBeLessThan(FIGHTERS.telimia.moves.special.damage / 4);
  });

  it("les pétales de Telimia passent au-dessus d'un adversaire accroupi", () => {
    const m = facing("telimia", "brann", 4);
    const hp = m.f[1].hp;
    run(m, (k) => [k === 0 ? Btn.tech : 0, Btn.down], 150);
    expect(m.f[1].hp).toBe(hp);
  });

  it("la glissade d'Elle est un coup bas qui met au sol", () => {
    const m = facing("elle", "brann", 2.5);
    run(m, (k) => [k === 0 ? Btn.special : 0, Btn.guard], 40);
    expect(m.f[1].state).toBe("knockdown");
  });

  it("le contre-ut de Kayn pare un coup au corps à corps et riposte", () => {
    const m = facing("kayn", "brann", 1.2);
    const kayn = m.f[0].hp;
    const brann = m.f[1].hp;
    const ev = run(m, (k) => [k === 0 ? Btn.tech : 0, k === 0 ? Btn.heavy : 0], 60);
    expect(ev).toContainEqual(expect.objectContaining({ type: "parry", who: 0 }));
    expect(m.f[0].hp).toBe(kayn);
    expect(m.f[1].hp).toBeLessThan(brann);
  });

  it("le contre-ut de Kayn ne pare pas une projection", () => {
    const m = facing("kayn", "brann", 1.1);
    const ev = run(m, (k) => [k === 0 ? Btn.tech : 0, k === 4 ? Btn.light | Btn.heavy : 0], 60);
    expect(ev).toContainEqual({ type: "grab", who: 1 });
    expect(ev.some((e) => e.type === "parry")).toBe(false);
  });

  it("la révérence de Kayn plonge sur une garde accroupie", () => {
    const crouch = facing("kayn", "brann", 1.2);
    const hit = run(crouch, (k) => [k === 0 ? Btn.heavy : 0, Btn.guard | Btn.down], 50);
    expect(hit.some((e) => e.type === "hit" && !e.blocked)).toBe(true);

    const stand = facing("kayn", "brann", 1.2);
    const ev = run(stand, (k) => [k === 0 ? Btn.heavy : 0, Btn.guard], 50);
    expect(ev.some((e) => e.type === "hit" && e.blocked)).toBe(true);
  });

  it("l'aria finale de Kayn traverse un projectile et met au sol à la dernière note", () => {
    const m = facing("kayn", "shin", 6);
    m.f[0].meter = METER_MAX;
    const kayn = m.f[0].hp;
    const ev = run(m, (k) => [k === 0 ? Btn.super : 0, k === 0 ? Btn.special : 0], 150);
    expect(ev.some((e) => e.type === "clash")).toBe(true);
    expect(m.f[0].hp).toBe(kayn);
    expect(ev.filter((e) => e.type === "hit" && e.who === 0 && !e.blocked).length).toBe(3);
    expect(ev.filter((e) => e.type === "frames" && e.who === 0).at(-1)).toMatchObject({ note: "knockdown" });
  });

  it("le court-circuit de Taila traverse l'adversaire et frappe au passage", () => {
    const m = facing("taila", "brann", 1.6);
    const hp = m.f[1].hp;
    run(m, (k) => [k === 0 ? Btn.special : 0, 0], 60);
    expect(m.f[0].x).toBeGreaterThan(m.f[1].x);
    expect(m.f[1].hp).toBeLessThan(hp);
  });

  it("le collet de Vesna attend au sol et met au sol qui marche dessus", () => {
    const m = facing("vesna", "brann", 5);
    const fwd = Btn.left;
    const ev = run(m, (k) => [k === 0 ? Btn.tech : 0, k > 60 ? fwd : 0], 200);
    const trap = ev.findIndex((e) => e.type === "projectile" && e.who === 0);
    expect(trap).toBeGreaterThanOrEqual(0);
    expect(ev.some((e) => e.type === "hit" && e.who === 0 && !e.blocked)).toBe(true);
    expect(ev.filter((e) => e.type === "frames" && e.who === 0).at(-1)).toMatchObject({ note: "knockdown" });
  });

  it("le disque de Mika revient et se rattrape", () => {
    const m = facing("mika", "brann", 8);
    m.f[1].x = 6.9;
    m.f[0].x = -6;
    run(m, (k) => [k === 0 ? Btn.tech : 0, 0], 40);
    expect(m.projectiles[0]!.vx).toBeGreaterThan(0);
    run(m, () => [0, 0], 40);
    expect(m.projectiles[0]!.vx).toBeLessThan(0);
    run(m, () => [0, 0], 60);
    expect(m.projectiles).toHaveLength(0);
    expect(m.f[1].hp).toBe(FIGHTERS.brann.health);
  });

  it("le poing de lave de Gorō use la garde trois fois plus", () => {
    const lava = facing("goro", "brann", 3);
    run(lava, (k) => [k === 0 ? Btn.tech : 0, Btn.guard], 80);
    const tetsu = facing("tetsu", "brann", 3);
    run(tetsu, (k) => [k === 0 ? Btn.tech : 0, Btn.guard], 80);
    expect(GUARD_MAX - lava.f[1].guard).toBeGreaterThan((GUARD_MAX - tetsu.f[1].guard) * 2.5);
  });

  it("la roulade de Kaede passe dans le dos", () => {
    const m = facing("kaede", "brann", 1.6);
    run(m, (k) => [k === 0 ? Btn.special : 0, 0], 40);
    expect(m.f[0].x).toBeGreaterThan(m.f[1].x);
  });

  it("la garde du fourreau d'Akane pare et riposte", () => {
    const m = facing("akane", "tetsu", 1.3);
    const ev = run(m, (k) => [k === 0 ? Btn.tech : 0, k === 0 ? Btn.heavy : 0], 60);
    expect(ev).toContainEqual(expect.objectContaining({ type: "parry", who: 0 }));
    expect(m.f[0].hp).toBe(FIGHTERS.akane.health);
  });

  it("le festin de l'oni saisit à travers la garde", () => {
    const m = facing("shura", "tetsu", 2);
    m.f[0].meter = METER_MAX;
    const ev = run(m, (k) => [k === 0 ? Btn.super : 0, Btn.guard], 90);
    expect(ev).toContainEqual({ type: "grab", who: 0 });
    expect(m.f[1].hp).toBeLessThan(FIGHTERS.tetsu.health - 200);
  });

  it("les éclairs jumeaux de Taila partent par paire", () => {
    const m = facing("taila", "brann", 5);
    const ev = run(m, (k) => [k === 0 ? Btn.tech : 0, 0], 60);
    expect(ev.filter((e) => e.type === "projectile" && e.who === 0).length).toBe(2);
  });
});

describe("provocation", () => {
  it("drains the opponent's meter when it runs to the gesture, then gives control back", () => {
    const m = fight();
    m.f[1].x = m.f[0].x + 4;
    m.f[1].meter = 600;
    const ev = run(m, (k) => [tap(Btn.taunt)(k), 0], TAUNT_FRAMES + 2);
    expect(ev).toContainEqual({ type: "taunt", who: 0 });
    expect(m.f[1].meter).toBe(350);
    expect(m.f[0].state).toBe("idle");
  });

  it("leaves the taunter open: a hit cancels it and the meter stays", () => {
    const m = fight();
    m.f[1].x = m.f[0].x + 1.2;
    m.f[1].meter = 600;
    const ev = run(m, (k) => [k === 0 ? Btn.taunt : 0, k === 4 ? Btn.light : 0], TAUNT_FRAMES);
    expect(ev.some((e) => e.type === "hit" && e.who === 1 && !e.blocked)).toBe(true);
    expect(ev.some((e) => e.type === "taunt")).toBe(false);
    expect(m.f[1].meter).toBeGreaterThanOrEqual(600);
  });
});

describe("premier coup et riposte", () => {
  it("marks only the first clean hit of the round", () => {
    const m = fight();
    m.f[1].x = m.f[0].x + 1.2;
    const ev = run(m, (k) => [k === 0 || k === 40 ? Btn.light : 0, 0], 80);
    const hits = ev.filter((e) => e.type === "hit" && !e.blocked);
    expect(hits.length).toBeGreaterThanOrEqual(2);
    expect(hits.map((e) => e.type === "hit" && e.first)).toEqual([true, ...hits.slice(1).map(() => false)]);
    expect(hits.some((e) => e.type === "hit" && e.reversal)).toBe(false);
  });

  it("calls a reversal when an attack leaves the guard on the first free frame", () => {
    const m = fight();
    m.f[1].x = m.f[0].x + 1;
    const back = Btn.left;
    // Le joueur 1 pare le coup rapide, puis martèle le coup rapide : il part dès la fin de la garde.
    let blocked = false;
    const ev = run(m, (k) => {
      blocked ||= m.f[0].state === "block";
      return [back | (blocked && k % 2 ? Btn.light : 0), k === 0 ? Btn.light : 0];
    }, 90);
    expect(ev.find((e) => e.type === "hit" && e.who === 1)).toMatchObject({ blocked: true });
    expect(ev.find((e) => e.type === "hit" && e.who === 0 && !e.blocked)).toMatchObject({ reversal: true });
  });
});

describe("relevé rapide", () => {
  const lyingFor = (m: Match) => {
    let k = 0;
    while (m.f[1].state === "knockdown" && k++ < 120) stepMatch(m, [0, 0]);
    return k;
  };

  it("gets up sooner with a tap, and rolls back with back held", () => {
    const slow = fight();
    slow.f[1].x = slow.f[0].x + 1.2;
    run(slow, (k) => [k === 0 ? Btn.down | Btn.heavy : 0, 0], 20);
    expect(slow.f[1].state).toBe("knockdown");
    const lying = lyingFor(slow);

    const quick = fight();
    quick.f[1].x = quick.f[0].x + 1.2;
    run(quick, (k) => [k === 0 ? Btn.down | Btn.heavy : 0, 0], 20);
    const x = quick.f[1].x;
    const ev: MatchEvent[] = [];
    let k = 0;
    while (quick.f[1].state === "knockdown" && k < 120) ev.push(...stepMatch(quick, [0, k++ % 2 ? Btn.guard | Btn.right : Btn.right]));
    expect(k).toBeLessThan(lying - 10);
    expect(ev).toContainEqual(expect.objectContaining({ type: "rise", who: 1, back: true }));
    expect(quick.f[1].x).toBeGreaterThan(x);
  });

  it("is not allowed after a super", () => {
    const m = fight();
    m.f[0].meter = METER_MAX;
    m.f[1].x = m.f[0].x + 1.2;
    const ev = run(m, (k) => [k === 0 ? Btn.super : 0, k > 30 && k % 2 ? Btn.guard : 0], 160);
    expect(ev.some((e) => e.type === "hit" && e.who === 0 && !e.blocked)).toBe(true);
    expect(ev.some((e) => e.type === "rise")).toBe(false);
  });
});
