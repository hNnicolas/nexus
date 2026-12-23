import { FIGHTERS, type FighterDef, type FighterId, type Move, type MoveId } from "./fighters";

export const FPS = 60;
const DT = 1 / FPS;
export const STAGE_HALF = 7;
export const ROUND_SECONDS = 99;
export const ROUNDS_TO_WIN = 2;
export const METER_MAX = 1000;
const GRAVITY = 30;
const BODY = 0.45;
const INTRO_FRAMES = 90;
const KO_FRAMES = 180;
const BUFFER = 6;
const KNOCKDOWN = 50;
const WAKEUP_INVULN = 20;
const FRICTION = 0.86;
/** Vitesse initiale qui, freinée par FRICTION à chaque image, parcourt un mètre. */
const SLIDE = (1 - FRICTION) * FPS;

/** `tech` et `rise` : touches directes des techniques, sans combinaison (tactile, accessibilité). */
export const Btn = { left: 1, right: 2, up: 4, down: 8, light: 16, heavy: 32, special: 64, tech: 128, rise: 256 } as const;
const ATTACK_BTNS = Btn.light | Btn.heavy | Btn.special | Btn.tech | Btn.rise;

export type FighterState = "idle" | "walk" | "back" | "jump" | "attack" | "hit" | "block" | "knockdown" | "dodge" | "ko" | "win";

export interface Fighter {
  id: FighterId;
  def: FighterDef;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 1 : regarde vers +x. */
  facing: 1 | -1;
  hp: number;
  meter: number;
  state: FighterState;
  /** Images écoulées dans l'état courant. */
  t: number;
  /** Images restantes d'étourdissement (touché, garde, à terre). */
  stun: number;
  move: MoveId | null;
  hitsDone: number;
  invuln: number;
  /** Coups encaissés d'affilée, pour réduire les dégâts des longs enchaînements. */
  combo: number;
  rounds: number;
  prev: number;
  buffer: { btn: number; frames: number };
  airAttack: boolean;
}

export interface Projectile {
  owner: 0 | 1;
  move: MoveId;
  x: number;
  y: number;
  vx: number;
  life: number;
}

export type MatchPhase = "intro" | "fight" | "ko" | "over";

export interface Match {
  f: [Fighter, Fighter];
  projectiles: Projectile[];
  phase: MatchPhase;
  phaseT: number;
  round: number;
  /** Images restantes dans la manche. */
  timer: number;
  /** Arrêt sur image après un coup. */
  hitstop: number;
  frame: number;
  /** Vainqueur de la manche ou du match ; null pour une égalité. */
  winner: 0 | 1 | null;
}

export type MatchEvent =
  | { type: "round"; round: number }
  | { type: "fight" }
  | { type: "attack"; who: 0 | 1; move: MoveId }
  | { type: "hit"; who: 0 | 1; damage: number; blocked: boolean; x: number; y: number; heavy: boolean; combo: number }
  | { type: "projectile"; who: 0 | 1; move: MoveId }
  | { type: "clash"; x: number; y: number }
  | { type: "jump"; who: 0 | 1 }
  | { type: "ko"; loser: 0 | 1 | null; timeout: boolean }
  | { type: "roundWin"; winner: 0 | 1 | null }
  | { type: "match"; winner: 0 | 1 | null };

const totalFrames = (m: Move) => m.startup + m.active + m.recovery;

function makeFighter(id: FighterId, side: 0 | 1): Fighter {
  const def = FIGHTERS[id];
  return {
    id,
    def,
    x: side ? 2.5 : -2.5,
    y: 0,
    vx: 0,
    vy: 0,
    facing: side ? -1 : 1,
    hp: def.health,
    meter: 0,
    state: "idle",
    t: 0,
    stun: 0,
    move: null,
    hitsDone: 0,
    invuln: 0,
    combo: 0,
    rounds: 0,
    prev: 0,
    buffer: { btn: 0, frames: 0 },
    airAttack: false,
  };
}

export function createMatch(p1: FighterId, p2: FighterId): Match {
  return { f: [makeFighter(p1, 0), makeFighter(p2, 1)], projectiles: [], phase: "intro", phaseT: INTRO_FRAMES, round: 1, timer: ROUND_SECONDS * FPS, hitstop: 0, frame: 0, winner: null };
}

function resetRound(m: Match) {
  m.f.forEach((f, i) => {
    const rounds = f.rounds;
    const meter = f.meter;
    Object.assign(f, makeFighter(f.id, i as 0 | 1), { rounds, meter });
  });
  m.projectiles = [];
  m.timer = ROUND_SECONDS * FPS;
  m.phase = "intro";
  m.phaseT = INTRO_FRAMES;
}

const setState = (f: Fighter, state: FighterState) => {
  f.state = state;
  f.t = 0;
};

const grounded = (f: Fighter) => f.y <= 0 && f.state !== "jump";
const actionable = (f: Fighter) => f.state === "idle" || f.state === "walk" || f.state === "back";

/** Bouton d'attaque mémorisé quelques images, pour qu'un appui un peu tôt ne soit pas perdu. */
function bufferInput(f: Fighter, input: number) {
  const pressed = input & ~f.prev & ATTACK_BTNS;
  if (pressed) f.buffer = { btn: f.buffer.frames > 0 ? f.buffer.btn | pressed : pressed, frames: BUFFER };
  else if (f.buffer.frames > 0) f.buffer.frames--;
}

function wantedMove(f: Fighter, input: number): MoveId | null {
  if (f.buffer.frames <= 0) return null;
  const b = f.buffer.btn;
  if (b & Btn.light && b & Btn.heavy && f.meter >= METER_MAX) return "super";
  if (b & Btn.rise) return "rise";
  if (b & Btn.tech) return "tech";
  if (b & Btn.special) {
    if (input & Btn.down) return "rise";
    return input & (f.facing === 1 ? Btn.right : Btn.left) ? "tech" : "special";
  }
  if (b & Btn.heavy) return "heavy";
  if (b & Btn.light) return "light";
  return null;
}

function startMove(m: Match, i: 0 | 1, id: MoveId, events: MatchEvent[]) {
  const f = m.f[i];
  if (id === "super") f.meter = 0;
  f.buffer = { btn: 0, frames: 0 };
  f.move = id;
  f.hitsDone = 0;
  if (f.state === "jump") f.airAttack = true;
  else {
    f.vx = 0;
    setState(f, "attack");
    const launch = f.def.moves[id].launch;
    if (launch) f.vy = launch;
  }
  f.t = 0;
  events.push({ type: "attack", who: i, move: id });
}

/** Les coups légers s'annulent dans un coup plus fort s'ils ont touché. */
const canCancel = (f: Fighter, next: MoveId) => f.state === "attack" && f.move === "light" && f.hitsDone > 0 && next !== "light" && f.t >= f.def.moves.light.startup;

function control(m: Match, i: 0 | 1, input: number, events: MatchEvent[]) {
  const f = m.f[i];
  bufferInput(f, input);
  const want = wantedMove(f, input);
  const fwd = f.facing === 1 ? Btn.right : Btn.left;
  const backBtn = f.facing === 1 ? Btn.left : Btn.right;
  if (want && (actionable(f) || canCancel(f, want))) return startMove(m, i, want, events);
  if (want && f.state === "jump" && !f.airAttack && (want === "light" || want === "heavy")) return startMove(m, i, want, events);
  if (!actionable(f)) return;
  const pressed = input & ~f.prev;
  if (input & Btn.down && pressed & (fwd | backBtn)) {
    setState(f, "dodge");
    f.vx = (pressed & fwd ? f.facing : -f.facing) * 12;
    f.invuln = 14;
    return;
  }
  if (input & Btn.up) {
    setState(f, "jump");
    f.vy = f.def.jump;
    f.vx = (input & fwd ? 1 : input & backBtn ? -1 : 0) * f.facing * f.def.walk * 1.1;
    f.airAttack = false;
    events.push({ type: "jump", who: i });
    return;
  }
  if (input & fwd && !(input & backBtn)) {
    if (f.state !== "walk") setState(f, "walk");
    f.vx = f.facing * f.def.walk;
  } else if (input & backBtn && !(input & fwd)) {
    if (f.state !== "back") setState(f, "back");
    f.vx = -f.facing * f.def.back;
  } else {
    if (f.state !== "idle") setState(f, "idle");
    f.vx = 0;
  }
}

/** Garde : en reculant (ou déjà en garde), au sol, sans attaquer. */
const guarding = (f: Fighter, input: number) => {
  const backBtn = f.facing === 1 ? Btn.left : Btn.right;
  return grounded(f) && (f.state === "block" || (actionable(f) && (input & backBtn) !== 0));
};

function applyHit(m: Match, att: 0 | 1, mv: Move, id: MoveId, x: number, y: number, inputs: [number, number], events: MatchEvent[], hitsLeft = 1) {
  const a = m.f[att];
  const v = m.f[1 - att]!;
  const dir = Math.sign(v.x - x) || a.facing;
  const per = mv.damage / (mv.hits ?? 1);
  if (guarding(v, inputs[(1 - att) as 0 | 1])) {
    const chip = Math.round(per * 0.12);
    v.hp = Math.max(1, v.hp - chip);
    setState(v, "block");
    v.stun = mv.blockstun;
    v.vx = dir * mv.push * SLIDE;
    a.meter = Math.min(METER_MAX, a.meter + per * 0.6);
    v.meter = Math.min(METER_MAX, v.meter + per * 0.5);
    m.hitstop = 4;
    events.push({ type: "hit", who: att, damage: chip, blocked: true, x, y, heavy: id !== "light", combo: 0 });
    return;
  }
  const scale = Math.max(0.4, 0.88 ** v.combo);
  const damage = Math.max(1, Math.round(per * scale));
  v.hp = Math.max(0, v.hp - damage);
  v.combo++;
  a.meter = Math.min(METER_MAX, a.meter + per * 1.2);
  v.meter = Math.min(METER_MAX, v.meter + per * 0.8);
  m.hitstop = id === "light" ? 5 : 8;
  events.push({ type: "hit", who: att, damage, blocked: false, x, y, heavy: id !== "light", combo: v.combo });
  // Une armure encaisse les coups sans lâcher son attaque.
  const vm = v.move && v.state === "attack" ? v.def.moves[v.move] : null;
  if (vm?.armor && v.t < vm.startup + vm.active && v.hp > 0) return;
  v.move = null;
  const last = hitsLeft <= 1;
  if (v.hp <= 0 || (mv.knockdown && last) || v.y > 0) {
    setState(v, "knockdown");
    v.stun = KNOCKDOWN;
    v.vx = dir * Math.max(mv.push, 1) * SLIDE;
    v.vy = v.y > 0 || mv.knockdown ? 4 : 0;
  } else {
    setState(v, "hit");
    v.stun = mv.hitstun;
    v.vx = dir * mv.push * SLIDE;
  }
}

/** Zone de coup de l'attaque en cours, si elle est active à cette image. */
function activeBox(f: Fighter): { mv: Move; from: number; to: number } | null {
  if (!f.move) return null;
  const mv = f.def.moves[f.move];
  if (mv.projectile || f.t < mv.startup || f.t >= mv.startup + mv.active) return null;
  const a = f.x + f.facing * mv.reach[0];
  const b = f.x + f.facing * mv.reach[1];
  return { mv, from: Math.min(a, b), to: Math.max(a, b) };
}

function attackFrame(m: Match, i: 0 | 1, inputs: [number, number], events: MatchEvent[]) {
  const f = m.f[i];
  const o = m.f[1 - i]!;
  if (!f.move) return;
  const mv = f.def.moves[f.move];
  if (mv.lunge && f.state === "attack" && f.t < mv.startup + mv.active) f.vx = (f.facing * mv.lunge) / ((mv.startup + mv.active) * DT);
  else if (f.state === "attack") f.vx = 0;
  if (mv.invuln) f.invuln = f.t >= mv.invuln[0] && f.t < mv.invuln[1] ? 1 : 0;

  const hits = mv.hits ?? 1;
  const step = mv.active / hits;
  const k = f.t - mv.startup;
  if (mv.projectile && k >= 0 && k < mv.active && Math.floor(k / step) === f.hitsDone && f.hitsDone < hits) {
    f.hitsDone++;
    m.projectiles.push({ owner: i, move: f.move, x: f.x + f.facing * 0.7, y: f.y + (mv.projectile.y ?? 1), vx: f.facing * mv.projectile.speed, life: mv.projectile.life });
    events.push({ type: "projectile", who: i, move: f.move });
    return;
  }
  const box = activeBox(f);
  if (!box || o.invuln > 0 || o.state === "ko" || o.state === "knockdown") return;
  // Plusieurs coups : un par tranche des images actives.
  if (Math.floor(k / step) < f.hitsDone || f.hitsDone >= hits) return;
  const top = f.y + 1.8;
  if (o.x + BODY < box.from || o.x - BODY > box.to || o.y > top || o.y + 1.7 < f.y) return;
  f.hitsDone++;
  applyHit(m, i, mv, f.move, (Math.max(box.from, o.x - BODY) + Math.min(box.to, o.x + BODY)) / 2, f.y + 1.2, inputs, events, hits - f.hitsDone + 1);
}

function physics(f: Fighter) {
  if (f.state === "jump" || f.y > 0 || f.vy > 0) {
    f.vy -= GRAVITY * DT;
    f.y += f.vy * DT;
    if (f.y <= 0) {
      f.y = 0;
      f.vy = 0;
      if (f.state === "jump") {
        setState(f, "idle");
        f.move = null;
        f.vx = 0;
      }
    }
  }
  f.x += f.vx * DT;
  if (f.state === "hit" || f.state === "block" || f.state === "dodge" || f.state === "knockdown") f.vx *= FRICTION;
}

function separate(m: Match) {
  const [a, b] = m.f;
  const dx = b.x - a.x;
  const overlap = BODY * 2 - Math.abs(dx);
  if (overlap > 0 && Math.abs(a.y - b.y) < 1.6) {
    const s = Math.sign(dx) || 1;
    a.x -= (s * overlap) / 2;
    b.x += (s * overlap) / 2;
  }
  for (const f of m.f) {
    // Contre un mur, le recul revient à l'attaquant.
    const out = Math.abs(f.x) - STAGE_HALF;
    if (out > 0) {
      const o = f === a ? b : a;
      f.x = Math.sign(f.x) * STAGE_HALF;
      if (f.state === "hit" || f.state === "block") o.x -= Math.sign(f.x) * out;
    }
  }
  // Le mur a pu ramener l'un sur l'autre : celui qui n'est pas acculé recule de tout le chevauchement.
  const d = b.x - a.x;
  const left = BODY * 2 - Math.abs(d);
  if (left > 0 && Math.abs(a.y - b.y) < 1.6) {
    const s = Math.sign(d) || 1;
    if (Math.abs(a.x) >= STAGE_HALF) b.x += s * left;
    else a.x -= s * left;
  }
}

function updateStates(m: Match) {
  for (const f of m.f) {
    f.t++;
    if (f.invuln > 0 && !f.move) f.invuln--;
    if (f.state === "attack" && f.move && f.t >= totalFrames(f.def.moves[f.move])) {
      f.move = null;
      f.invuln = 0;
      setState(f, "idle");
    }
    if (f.state === "jump" && f.move && f.t >= totalFrames(f.def.moves[f.move])) f.move = null;
    if (f.state === "dodge" && f.t >= 18) setState(f, "idle");
    if ((f.state === "hit" || f.state === "block") && --f.stun <= 0) setState(f, "idle");
    if (f.state === "knockdown" && f.hp > 0 && f.y <= 0 && --f.stun <= 0) {
      setState(f, "idle");
      f.combo = 0;
      f.invuln = WAKEUP_INVULN;
    }
    if (f.state === "idle" || f.state === "walk" || f.state === "back") f.combo = 0;
  }
}

function faceEachOther(m: Match) {
  const [a, b] = m.f;
  for (const [f, o] of [[a, b], [b, a]] as const) if (actionable(f) || f.state === "block") f.facing = o.x >= f.x ? 1 : -1;
}

function moveProjectiles(m: Match, inputs: [number, number], events: MatchEvent[]) {
  const list = m.projectiles;
  for (const p of list) {
    p.x += p.vx * DT;
    p.life--;
  }
  // Deux projectiles qui se croisent s'annulent.
  for (const p of list)
    for (const q of list)
      if (p !== q && p.owner !== q.owner && p.life > 0 && q.life > 0 && Math.abs(p.x - q.x) < 0.5) {
        p.life = q.life = 0;
        events.push({ type: "clash", x: (p.x + q.x) / 2, y: p.y });
      }
  for (const p of list) {
    if (p.life <= 0) continue;
    const o = m.f[1 - p.owner]!;
    const mv = m.f[p.owner].def.moves[p.move];
    if (Math.abs(p.x) > STAGE_HALF + 2) p.life = 0;
    else if (o.invuln <= 0 && o.state !== "ko" && o.state !== "knockdown" && Math.abs(o.x - p.x) < BODY + mv.projectile!.size / 2 && p.y > o.y + 0.2 && p.y < o.y + 1.8) {
      p.life = 0;
      applyHit(m, p.owner, mv, p.move, p.x, p.y, inputs, events, mv.hits ?? 1);
    }
  }
  m.projectiles = list.filter((p) => p.life > 0);
}

function endRound(m: Match, loser: 0 | 1 | null, timeout: boolean, events: MatchEvent[]) {
  m.phase = "ko";
  m.phaseT = KO_FRAMES;
  m.projectiles = [];
  m.winner = loser === null ? null : ((1 - loser) as 0 | 1);
  events.push({ type: "ko", loser, timeout });
  if (loser !== null) {
    const l = m.f[loser];
    if (l.state !== "knockdown") setState(l, "ko");
    l.stun = 9999;
  }
  for (const [i, f] of m.f.entries()) if (loser === null || i !== loser) f.rounds++;
  events.push({ type: "roundWin", winner: m.winner });
}

/** Une image de match. `inputs` : boutons tenus par chaque joueur (masque de `Btn`). */
export function stepMatch(m: Match, inputs: [number, number]): MatchEvent[] {
  const events: MatchEvent[] = [];
  m.frame++;
  if (m.hitstop > 0) {
    m.hitstop--;
    m.f.forEach((f, i) => {
      bufferInput(f, inputs[i as 0 | 1]);
      f.prev = inputs[i as 0 | 1];
    });
    return events;
  }

  if (m.phase === "intro") {
    if (m.phaseT === INTRO_FRAMES) events.push({ type: "round", round: m.round });
    if (--m.phaseT <= 0) {
      m.phase = "fight";
      events.push({ type: "fight" });
    }
    m.f.forEach((f, i) => (f.prev = inputs[i as 0 | 1]));
    return events;
  }

  if (m.phase === "fight") {
    faceEachOther(m);
    control(m, 0, inputs[0], events);
    control(m, 1, inputs[1], events);
  }
  for (const i of [0, 1] as const) attackFrame(m, i, inputs, events);
  for (const f of m.f) physics(f);
  separate(m);
  if (m.phase === "fight") moveProjectiles(m, inputs, events);
  updateStates(m);
  m.f.forEach((f, i) => (f.prev = inputs[i as 0 | 1]));

  if (m.phase === "fight") {
    const [a, b] = m.f;
    if (a.hp <= 0 || b.hp <= 0) endRound(m, a.hp <= 0 && b.hp <= 0 ? null : a.hp <= 0 ? 0 : 1, false, events);
    else if (--m.timer <= 0) {
      const ra = a.hp / a.def.health;
      const rb = b.hp / b.def.health;
      endRound(m, ra === rb ? null : ra < rb ? 0 : 1, true, events);
    }
  } else if (m.phase === "ko") {
    if (m.phaseT === KO_FRAMES - 60 && m.winner !== null) {
      const w = m.f[m.winner];
      if (w.hp > 0) {
        setState(w, "win");
        w.move = null;
        w.vx = 0;
      }
    }
    if (--m.phaseT <= 0) {
      const done = m.f.some((f) => f.rounds >= ROUNDS_TO_WIN);
      if (done) {
        m.phase = "over";
        const [a, b] = m.f;
        m.winner = a.rounds === b.rounds ? null : a.rounds > b.rounds ? 0 : 1;
        events.push({ type: "match", winner: m.winner });
      } else {
        m.round++;
        resetRound(m);
      }
    }
  }
  return events;
}

export const timerSeconds = (m: Match) => Math.ceil(m.timer / FPS);
