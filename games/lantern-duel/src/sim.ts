import { EX_OF, FIGHTERS, type FighterDef, type FighterId, type Move, type MoveId } from "./fighters";

export const FPS = 60;
const DT = 1 / FPS;
export const STAGE_HALF = 7;
export const ROUND_SECONDS = 99;
export const ROUNDS_TO_WIN = 2;
export const METER_MAX = 1000;
/** Technique renforcée : un quart de jauge. */
export const EX_COST = 250;
const GRAVITY = 30;
const BODY = 0.45;
const INTRO_FRAMES = 90;
/** Première manche : le temps des entrées. */
export const INTRO_FIRST = 150;
/** Provocation : sans défense tout du long ; si elle va jusqu'au geste, la jauge adverse fond. */
export const TAUNT_FRAMES = 80;
const TAUNT_AT = 50;
const TAUNT_DRAIN = 250;
const KO_FRAMES = 180;
const BUFFER = 6;
export const KNOCKDOWN = 50;
/** Relevé rapide : images au sol qui restent après l'appui ; recul de la roulade arrière. */
const QUICK_RISE = 18;
const BACK_RISE = 6;
const WAKEUP_INVULN = 20;
const FRICTION = 0.86;
/** Images pendant lesquelles un coup qui a porté peut s'annuler dans le suivant. */
const CANCEL_WINDOW = 12;
/** Coups rapides enchaînés au plus avant de devoir passer à un coup plus fort. */
const LIGHT_CHAIN = 3;
/** Délai maximal entre deux appuis d'une même direction pour une esquive. */
const DOUBLE_TAP = 12;
/** Images après avoir repris la main (coup encaissé, garde, chute) pendant lesquelles un coup lancé est une riposte. */
const REVERSAL_WINDOW = 3;
/** Un adversaire projeté en l'air peut encore être touché ce nombre de fois. */
const JUGGLES = 2;
/** Entraînement : images au calme avant que la santé revienne au plein. */
const REFILL = 45;
/** Hauteur touchable debout et accroupi : un projectile haut passe au-dessus d'un adversaire baissé. */
const STAND_HEIGHT = 1.75;
const CROUCH_HEIGHT = 1.15;
/** Écart entre les corps sous lequel une projection saisit. */
const THROW_GAP = 0.4;
/** Images de saisie pendant lesquelles la victime peut se dégager, puis durée totale de la saisie. */
const TECH_WINDOW = 10;
const THROW_HOLD = 22;
/** Images à l'abri des projections en sortant d'une garde ou d'un coup encaissé. */
const THROW_PROTECT = 6;
/** Jauge d'étourdissement : pleine, le combattant titube ; elle se vide après un temps sans être touché. */
export const STUN_MAX = 1000;
const STUN_DECAY_AFTER = 90;
const STUN_DECAY = 5;
/** Étourdi : images sans pouvoir agir, écourtées par chaque appui (marteler les touches). */
const DIZZY = 160;
const DIZZY_MIN = 50;
const DIZZY_MASH = 4;
/** Jauge de garde : chaque coup paré l'entame ; vide, la garde se brise et laisse le combattant ouvert. */
export const GUARD_MAX = 1000;
const GUARD_REGEN_AFTER = 60;
const GUARD_REGEN = 4;
const GUARD_BREAK = 42;
/** Vitesse initiale qui, freinée par FRICTION à chaque image, parcourt un mètre. */
const SLIDE = (1 - FRICTION) * FPS;

/**
 * `tech`, `rise` et `super` : touches directes des techniques et de la furie, sans combinaison (tactile, accessibilité).
 * `guard` : garde sur place, esquive avec une direction. Rapide + fort : projection au contact, furie sinon (jauge pleine).
 */
export const Btn = { left: 1, right: 2, up: 4, down: 8, light: 16, heavy: 32, special: 64, tech: 128, rise: 256, guard: 512, super: 1024, taunt: 2048 } as const;
const ATTACK_BTNS = Btn.light | Btn.heavy | Btn.special | Btn.tech | Btn.rise | Btn.super;

export type FighterState = "idle" | "walk" | "back" | "crouch" | "jump" | "attack" | "hit" | "block" | "broken" | "dizzy" | "knockdown" | "dodge" | "taunt" | "thrown" | "ko" | "win";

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
  /** Directions successives en notation du pavé numérique (6 : avant, 2 : bas), avec leur image de début. */
  dirs: { d: number; at: number }[];
  /** Dernier appui d'une direction horizontale (1 : avant, -1 : arrière), pour le double appui. */
  tap: { rel: number; at: number };
  /** L'attaque en cours a touché, en garde ou non : elle peut s'annuler dans la suivante. */
  connected: boolean;
  /** Rang de l'attaque dans l'enchaînement en cours (0 : premier coup). */
  chain: number;
  juggle: number;
  /** Accroupi (au repos, en garde ou pendant un coup bas) : plus bas à toucher, pare les coups bas. */
  crouching: boolean;
  throwProtect: number;
  /** Images depuis la reprise de la main après un coup encaissé, une garde ou une chute ; riposte : coup lancé aussitôt. */
  freed: number;
  reversal: boolean;
  /** Chute lourde (furie, projection, saisie) : pas de relevé rapide. */
  hardDown: boolean;
  /** Projection en arrière : la victime retombe de l'autre côté. */
  throwBack: boolean;
  /** Jauge d'étourdissement (0 à STUN_MAX) et images depuis le dernier coup encaissé. */
  dizzy: number;
  sinceHit: number;
  /** Étourdi en tombant : titube au réveil. */
  dizzyPending: boolean;
  /** Pas de nouvel étourdissement avant d'avoir repris la main. */
  dizzyLock: boolean;
  /** Jauge de garde (GUARD_MAX à 0) et images depuis la dernière garde. */
  guard: number;
  sinceBlock: number;
}

export interface Projectile {
  owner: 0 | 1;
  move: MoveId;
  x: number;
  y: number;
  vx: number;
  life: number;
  /** Tirs restants de la salve, celui-ci compris : seul le dernier met au sol. */
  left: number;
}

export type MatchPhase = "intro" | "fight" | "ko" | "over";

/** Issue d'une manche : K.-O., parfait (sans perdre de santé), achevé par la furie, au temps, ou égalité. */
export type RoundHow = "ko" | "perfect" | "super" | "time" | "draw";
export interface RoundResult {
  winner: 0 | 1 | null;
  how: RoundHow;
  /** Part de santé restante au vainqueur (0 sur une égalité) et secondes restantes au chrono. */
  life: number;
  time: number;
}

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
  /** Entraînement : ni chrono ni K.-O., jauge pleine, santé rendue au calme. */
  training: boolean;
  /** Images passées au calme par chaque combattant (entraînement). */
  calm: [number, number];
  /** Manches jouées, dans l'ordre. */
  results: RoundResult[];
  /** Dernier coup à avoir porté dans la manche. */
  finisher: MoveId | null;
  /** Un coup a déjà porté (hors garde) dans la manche. */
  opened: boolean;
}

export type MatchEvent =
  | { type: "round"; round: number; final: boolean }
  | { type: "fight" }
  | { type: "attack"; who: 0 | 1; move: MoveId }
  /** `first` : premier coup de la manche ; `reversal` : riposte lancée dès la reprise de la main. */
  | { type: "hit"; who: 0 | 1; damage: number; blocked: boolean; x: number; y: number; heavy: boolean; combo: number; counter: boolean; first: boolean; reversal: boolean }
  | { type: "projectile"; who: 0 | 1; move: MoveId }
  | { type: "clash"; x: number; y: number }
  | { type: "grab"; who: 0 | 1 }
  | { type: "tech"; who: 0 | 1; x: number; y: number }
  /** Parade réussie : `who` a paré et riposte. */
  | { type: "parry"; who: 0 | 1; x: number; y: number }
  | { type: "dizzy"; who: 0 | 1 }
  | { type: "guardBreak"; who: 0 | 1; x: number; y: number }
  | { type: "jump"; who: 0 | 1 }
  /** Relevé rapide, sur place ou en roulant en arrière. */
  | { type: "rise"; who: 0 | 1; back: boolean; x: number }
  /** Provocation menée à son terme : la jauge de l'adversaire baisse. */
  | { type: "taunt"; who: 0 | 1 }
  | { type: "ko"; loser: 0 | 1 | null; timeout: boolean; how: RoundHow }
  /** Données d'image d'un coup qui a porté : mise en route et avantage à la sortie (positif : l'attaquant rejoue le premier). */
  | { type: "frames"; who: 0 | 1; move: MoveId; startup: number; blocked: boolean; advantage: number | null; note: "knockdown" | "dizzy" | "broken" | null }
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
    dirs: [],
    tap: { rel: 0, at: -99 },
    connected: false,
    chain: 0,
    juggle: 0,
    crouching: false,
    throwProtect: 0,
    freed: 999,
    reversal: false,
    hardDown: false,
    throwBack: false,
    dizzy: 0,
    sinceHit: 0,
    dizzyPending: false,
    dizzyLock: false,
    guard: GUARD_MAX,
    sinceBlock: 0,
  };
}

export function createMatch(p1: FighterId, p2: FighterId, training = false): Match {
  return {
    f: [makeFighter(p1, 0), makeFighter(p2, 1)],
    projectiles: [],
    phase: "intro",
    phaseT: INTRO_FIRST,
    round: 1,
    timer: ROUND_SECONDS * FPS,
    hitstop: 0,
    frame: 0,
    winner: null,
    training,
    calm: [0, 0],
    results: [],
    finisher: null,
    opened: false,
  };
}

function train(m: Match) {
  m.f.forEach((f, i) => {
    f.meter = METER_MAX;
    f.hp = Math.max(1, f.hp);
    const calm = (f.state === "idle" || f.state === "walk" || f.state === "back") && f.y <= 0;
    m.calm[i] = calm ? m.calm[i]! + 1 : 0;
    if (m.calm[i]! >= REFILL) {
      f.hp = f.def.health;
      f.dizzy = 0;
      f.guard = GUARD_MAX;
    }
  });
}

function resetRound(m: Match) {
  m.f.forEach((f, i) => {
    const rounds = f.rounds;
    const meter = f.meter;
    Object.assign(f, makeFighter(f.id, i as 0 | 1), { rounds, meter });
  });
  m.projectiles = [];
  m.finisher = null;
  m.opened = false;
  m.timer = ROUND_SECONDS * FPS;
  m.phase = "intro";
  m.phaseT = INTRO_FRAMES;
}

const setState = (f: Fighter, state: FighterState) => {
  f.state = state;
  f.t = 0;
};

const grounded = (f: Fighter) => f.y <= 0 && f.state !== "jump";
const actionable = (f: Fighter) => f.state === "idle" || f.state === "walk" || f.state === "back" || f.state === "crouch";

/** Bouton d'attaque mémorisé quelques images, pour qu'un appui un peu tôt ne soit pas perdu ; l'arrêt sur image ne l'use pas. */
function bufferInput(f: Fighter, input: number, frame: number, tick = true) {
  const pressed = input & ~f.prev & ATTACK_BTNS;
  if (pressed) f.buffer = { btn: f.buffer.frames > 0 ? f.buffer.btn | pressed : pressed, frames: BUFFER };
  else if (tick && f.buffer.frames > 0) f.buffer.frames--;
  const fwd = input & (f.facing === 1 ? Btn.right : Btn.left) ? 1 : 0;
  const back = input & (f.facing === 1 ? Btn.left : Btn.right) ? 1 : 0;
  const d = 5 + fwd - back + (input & Btn.down ? -3 : input & Btn.up ? 3 : 0);
  if (f.dirs.at(-1)?.d !== d) {
    f.dirs.push({ d, at: frame });
    if (f.dirs.length > 12) f.dirs.shift();
  }
}

/** Positions, dans l'historique, des étapes d'une manipulation récente (de la plus ancienne à la plus récente), ou null. */
function motion(f: Fighter, frame: number, steps: number[][], window: number): number[] | null {
  const found: number[] = [];
  let k = steps.length - 1;
  for (let i = f.dirs.length - 1; i >= 0 && k >= 0; i--) {
    if (f.dirs[i]!.at < frame - window) break;
    if (steps[k]!.includes(f.dirs[i]!.d)) {
      found.unshift(i);
      k--;
    }
  }
  return k < 0 ? found : null;
}

const QCF = [[1, 2], [3, 6]];
const QCB = [[2, 3], [1, 4]];
/** Avant bref, bas, bas-avant : l'avant initial doit être un appui, pas une marche, pour ne pas voler le quart de cercle. */
function dragon(f: Fighter, frame: number) {
  const hit = motion(f, frame, [[6], [1, 2], [3, 6]], 14);
  if (!hit) return false;
  const next = f.dirs[hit[0]! + 1];
  return !!next && next.at - f.dirs[hit[0]!]!.at <= 8;
}

function wantedMove(f: Fighter, input: number, frame: number): MoveId | null {
  if (f.buffer.frames <= 0) return null;
  const b = f.buffer.btn;
  if (b & Btn.super && f.meter >= METER_MAX) return "super";
  if (b & Btn.light && b & Btn.heavy) return "throw";
  // Coup fort appuyé avec la technique : version renforcée, si la jauge le permet.
  const ex = (id: MoveId): MoveId => (b & Btn.heavy && f.meter >= EX_COST ? (EX_OF[id] ?? id) : id);
  if (b & Btn.rise) return ex("rise");
  if (b & Btn.tech) return ex("tech");
  const fwd = (input & (f.facing === 1 ? Btn.right : Btn.left)) !== 0;
  if (b & Btn.special) {
    if (f.meter >= METER_MAX && motion(f, frame, [...QCF, ...QCF], 30)) return "super";
    if (dragon(f, frame)) return ex("rise");
    if (motion(f, frame, QCF, 14)) return ex("tech");
    if (motion(f, frame, QCB, 14)) return ex("rev");
    // Raccourcis sans manipulation : bas, avant ou arrière + spéciale.
    if (input & Btn.down) return ex("rise");
    if (fwd) return ex("tech");
    return ex(input & (f.facing === 1 ? Btn.left : Btn.right) ? "rev" : "special");
  }
  const low = (input & Btn.down) !== 0;
  if (b & Btn.heavy) return low ? "sweep" : fwd ? "command" : "heavy";
  if (b & Btn.light) return low ? "low" : "light";
  return null;
}

/** Saisissable : au sol, ni en l'air, ni étourdi, ni intouchable, ni tout juste sorti d'une garde. */
const throwable = (o: Fighter) => grounded(o) && o.invuln <= 0 && o.throwProtect <= 0 && (actionable(o) || o.state === "attack" || o.state === "dizzy");
const inThrowRange = (f: Fighter, o: Fighter) => Math.abs(o.x - f.x) <= BODY * 2 + THROW_GAP;

function startMove(m: Match, i: 0 | 1, id: MoveId, events: MatchEvent[], input = 0) {
  const f = m.f[i];
  if (id === "super") f.meter = 0;
  else if (f.def.moves[id].ex) f.meter -= EX_COST;
  if (id === "throw") f.throwBack = (input & (f.facing === 1 ? Btn.left : Btn.right)) !== 0;
  f.chain = f.state === "attack" && f.connected ? f.chain + 1 : 0;
  f.reversal = f.state !== "jump" && f.freed <= REVERSAL_WINDOW;
  f.buffer = { btn: 0, frames: 0 };
  f.move = id;
  f.hitsDone = 0;
  f.connected = false;
  f.crouching = f.def.moves[id].level === "low";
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

const RANK: Record<MoveId, number> = { light: 0, low: 0, heavy: 1, sweep: 1, command: 1, special: 2, tech: 2, rise: 2, rev: 2, exSpecial: 2, exTech: 2, exRise: 2, exRev: 2, super: 3, throw: 9 };

/**
 * Enchaînements, sur un coup qui a porté (même en garde) : coups rapides en chaîne, puis coup fort,
 * puis spéciale ou technique, et la furie pour conclure n'importe quel coup.
 */
function canCancel(f: Fighter, next: MoveId) {
  if (f.state !== "attack" || !f.move || !f.connected) return false;
  const mv = f.def.moves[f.move];
  if (f.t < mv.startup || f.t > mv.startup + mv.active + CANCEL_WINDOW) return false;
  if (next === "throw" || f.move === "throw" || f.move === "sweep" || f.move === "command") return false;
  if (next === "super") return f.move !== "super";
  // Coups rapides, debout ou bas, en chaîne : trois au plus.
  if (RANK[f.move] === 0) return RANK[next] > 0 || f.chain < LIGHT_CHAIN - 1;
  return f.move === "heavy" && RANK[next] >= 2;
}

function dodge(f: Fighter, rel: number) {
  setState(f, "dodge");
  f.vx = rel * f.facing * 12;
  f.invuln = 14;
  f.tap = { rel: 0, at: -99 };
}

function control(m: Match, i: 0 | 1, input: number, events: MatchEvent[]) {
  const f = m.f[i];
  const o = m.f[1 - i]!;
  bufferInput(f, input, m.frame);
  let want = wantedMove(f, input, m.frame);
  // Saisi : rapide + fort tout de suite dégage la projection.
  if (f.state === "thrown") {
    // Seule la projection commune se dégage : une saisie de commande (spéciale, furie) est imparable et indégageable.
    if (want === "throw" && f.t <= TECH_WINDOW && o.move === "throw") techThrow(m, i, events);
    return;
  }
  // Étourdi : chaque nouvel appui (touche ou direction) raccourcit l'étourdissement.
  // Au sol après une chute légère : une touche relève plus tôt, avec arrière en roulant pour reprendre de la distance.
  if (f.state === "knockdown") {
    const tapped = input & ~f.prev & (ATTACK_BTNS | Btn.guard);
    if (tapped && !f.hardDown && f.hp > 0 && f.y <= 0 && f.stun > QUICK_RISE) {
      const back = (input & (f.facing === 1 ? Btn.left : Btn.right)) !== 0;
      f.stun = QUICK_RISE;
      if (back) f.vx = -f.facing * BACK_RISE;
      events.push({ type: "rise", who: i, back, x: f.x });
    }
    return;
  }
  if (f.state === "dizzy") {
    if (input & ~f.prev) f.stun = Math.max(f.stun - DIZZY_MASH, DIZZY_MIN - f.t, 1);
    f.buffer = { btn: 0, frames: 0 };
    return;
  }
  const fwd = f.facing === 1 ? Btn.right : Btn.left;
  const backBtn = f.facing === 1 ? Btn.left : Btn.right;
  // Rapide + fort : projection au contact, furie à distance si la jauge est pleine, coup rapide sinon.
  if (want === "throw" && !(actionable(f) && inThrowRange(f, o))) want = f.meter >= METER_MAX && f.state !== "jump" ? "super" : f.state === "jump" ? "heavy" : "light";
  if (f.state === "jump" && want === "low") want = "light";
  if (f.state === "jump" && want === "sweep") want = "heavy";
  if (want && (actionable(f) || canCancel(f, want))) return startMove(m, i, want, events, input);
  if (want && f.state === "jump" && !f.airAttack && (want === "light" || want === "heavy")) return startMove(m, i, want, events);
  if (f.state === "block") f.crouching = (input & Btn.down) !== 0;
  if (!actionable(f)) return;
  const pressed = input & ~f.prev;
  f.crouching = false;
  if (pressed & Btn.taunt && f.y <= 0) {
    setState(f, "taunt");
    f.vx = 0;
    return;
  }
  // Touche de garde : avec une direction, esquive de ce côté ; seule, garde sur place.
  if (input & Btn.guard) {
    const dir = input & (fwd | backBtn);
    if (dir && dir !== (fwd | backBtn) && (pressed & (fwd | backBtn | Btn.guard)) !== 0) return dodge(f, dir & fwd ? 1 : -1);
    const low = (input & Btn.down) !== 0;
    if (f.state !== (low ? "crouch" : "idle")) setState(f, low ? "crouch" : "idle");
    f.crouching = low;
    f.vx = 0;
    return;
  }
  // Esquive : double appui d'une direction.
  if (!(input & Btn.down) && pressed & (fwd | backBtn)) {
    const rel = pressed & fwd ? 1 : -1;
    if (f.tap.rel === rel && m.frame - f.tap.at <= DOUBLE_TAP) return dodge(f, rel);
    f.tap = { rel, at: m.frame };
  }
  if (input & Btn.up) {
    setState(f, "jump");
    f.vy = f.def.jump;
    f.vx = (input & fwd ? 1 : input & backBtn ? -1 : 0) * f.facing * f.def.walk * 1.1;
    f.airAttack = false;
    events.push({ type: "jump", who: i });
    return;
  }
  // Bas : accroupi, immobile ; avec arrière, garde basse.
  if (input & Btn.down) {
    if (f.state !== "crouch") setState(f, "crouch");
    f.crouching = true;
    f.vx = 0;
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

/** Garde : en reculant, touche de garde tenue (ou déjà en garde), au sol, sans attaquer. */
const guarding = (f: Fighter, input: number) => {
  const backBtn = f.facing === 1 ? Btn.left : Btn.right;
  return grounded(f) && (f.state === "block" || (actionable(f) && (input & (backBtn | Btn.guard)) !== 0));
};

/** Une garde debout ne pare pas un coup bas ; une garde accroupie ne pare pas une attaque plongeante (sautée). */
function parries(v: Fighter, input: number, mv: Move, overhead: boolean) {
  if (mv.grab || !guarding(v, input)) return false;
  const low = (input & Btn.down) !== 0;
  return mv.level === "low" ? low : overhead || mv.level === "high" ? !low : true;
}

/** Coup qui porte, puis ses données d'image une fois l'état des deux combattants fixé. */
function applyHit(m: Match, att: 0 | 1, mv: Move, id: MoveId, x: number, y: number, inputs: [number, number], events: MatchEvent[], hitsLeft = 1, overhead = false) {
  const before = events.length;
  resolveHit(m, att, mv, id, x, y, inputs, events, hitsLeft, overhead);
  const a = m.f[att];
  const v = m.f[1 - att]!;
  const blocked = events.slice(before).some((e) => e.type === "hit" && e.blocked);
  if (!blocked) m.finisher = id;
  const note = v.state === "knockdown" ? "knockdown" : v.state === "dizzy" ? "dizzy" : v.state === "broken" ? "broken" : null;
  // Images restantes à l'attaquant (zéro si son projectile vole seul) contre l'étourdissement du défenseur.
  const busy = a.state === "attack" && a.move === id ? totalFrames(a.def.moves[id]) - a.t : 0;
  const advantage = note === "knockdown" || note === "dizzy" || v.state === "thrown" ? null : v.stun - busy;
  events.push({ type: "frames", who: att, move: id, startup: mv.startup, blocked, advantage, note });
}

function resolveHit(m: Match, att: 0 | 1, mv: Move, id: MoveId, x: number, y: number, inputs: [number, number], events: MatchEvent[], hitsLeft = 1, overhead = false) {
  const a = m.f[att];
  const v = m.f[1 - att]!;
  const dir = Math.sign(v.x - x) || a.facing;
  const per = mv.damage / (mv.hits ?? 1);
  if (a.move === id) a.connected = true;
  v.sinceHit = 0;
  if (parries(v, inputs[(1 - att) as 0 | 1], mv, overhead)) {
    const chip = Math.round(per * 0.12);
    v.hp = Math.max(1, v.hp - chip);
    v.sinceBlock = 0;
    v.guard = Math.max(0, v.guard - per * (id === "light" || id === "low" ? 2.2 : 3) * (mv.guardCrush ?? 1));
    if (v.guard <= 0) return breakGuard(m, att, x, y, dir, events);
    setState(v, "block");
    v.crouching = (inputs[(1 - att) as 0 | 1] & Btn.down) !== 0;
    v.stun = mv.blockstun;
    v.vx = dir * mv.push * SLIDE;
    a.meter = Math.min(METER_MAX, a.meter + per * 0.6);
    v.meter = Math.min(METER_MAX, v.meter + per * 0.5);
    m.hitstop = 4;
    events.push({ type: "hit", who: att, damage: chip, blocked: true, x, y, heavy: id !== "light", combo: 0, counter: false, first: false, reversal: false });
    return;
  }
  // Contre : touché pendant la mise en route de sa propre attaque.
  const counter = v.state === "attack" && v.move !== null && v.t < v.def.moves[v.move].startup;
  // Toucher un adversaire étourdi le réveille : un enchaînement gratuit, pas deux.
  const wasDizzy = v.state === "dizzy";
  if (wasDizzy) {
    v.dizzyLock = true;
    v.dizzy = 0;
  }
  const scale = Math.max(0.4, 0.88 ** v.combo) * (counter ? 1.2 : 1);
  const damage = Math.max(1, Math.round(per * scale));
  v.hp = Math.max(0, v.hp - damage);
  v.combo++;
  if (v.state === "knockdown") v.juggle++;
  a.meter = Math.min(METER_MAX, a.meter + per * 1.2);
  v.meter = Math.min(METER_MAX, v.meter + per * 0.8);
  m.hitstop = (id === "light" ? 5 : 8) + (counter ? 3 : 0);
  const first = !m.opened;
  m.opened = true;
  events.push({ type: "hit", who: att, damage, blocked: false, x, y, heavy: id !== "light", combo: v.combo, counter, first, reversal: a.reversal && a.move === id && v.combo === 1 });
  // Une armure encaisse les coups sans lâcher son attaque.
  const vm = v.move && v.state === "attack" ? v.def.moves[v.move] : null;
  if (vm?.armor && v.t < vm.startup + vm.active && v.hp > 0) return;
  v.move = null;
  v.crouching = false;
  const last = hitsLeft <= 1;
  // Étourdissement : les coups nets le remplissent, davantage en contre.
  if (!v.dizzyLock && !wasDizzy && v.hp > 0) {
    v.dizzy = Math.min(STUN_MAX, v.dizzy + per * (counter ? 3.2 : 2.2));
    if (v.dizzy >= STUN_MAX) {
      v.dizzyLock = true;
      if ((mv.knockdown && last) || v.y > 0) v.dizzyPending = true;
      else return startDizzy(v, dir, events, (1 - att) as 0 | 1);
    }
  }
  if (v.hp <= 0 || (mv.knockdown && last) || v.y > 0) {
    setState(v, "knockdown");
    v.stun = KNOCKDOWN;
    v.hardDown = id === "super" || id === "throw" || !!mv.grab;
    v.vx = dir * Math.max(mv.push, 1) * SLIDE;
    v.vy = v.y > 0 || mv.knockdown ? 4 : 0;
  } else {
    setState(v, "hit");
    v.stun = mv.hitstun + (counter ? 6 : 0);
    v.vx = dir * mv.push * SLIDE;
  }
}

function startDizzy(v: Fighter, dir: number, events: MatchEvent[], who: 0 | 1) {
  setState(v, "dizzy");
  v.stun = DIZZY;
  v.dizzy = STUN_MAX;
  v.dizzyPending = false;
  v.vx = dir * 0.6 * SLIDE;
  events.push({ type: "dizzy", who });
}

/** Garde brisée : le défenseur reste ouvert un long moment, puis sa jauge revient pleine. */
function breakGuard(m: Match, att: 0 | 1, x: number, y: number, dir: number, events: MatchEvent[]) {
  const v = m.f[1 - att]!;
  setState(v, "broken");
  v.crouching = false;
  v.stun = GUARD_BREAK;
  v.guard = GUARD_MAX;
  v.vx = dir * 0.8 * SLIDE;
  m.hitstop = 14;
  events.push({ type: "guardBreak", who: (1 - att) as 0 | 1, x, y });
}

/** À terre, on ne se fait plus toucher ; en l'air après un coup, quelques fois encore. */
const passing = (f: Fighter) => f.state === "attack" && !!f.move && !!f.def.moves[f.move].through && f.t < f.def.moves[f.move].startup + f.def.moves[f.move].active;
const hittable = (o: Fighter) => o.invuln <= 0 && o.state !== "ko" && o.state !== "thrown" && (o.state !== "knockdown" || (o.y > 0.2 && o.juggle < JUGGLES));
const height = (o: Fighter) => (o.crouching ? CROUCH_HEIGHT : STAND_HEIGHT);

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
    m.projectiles.push({ owner: i, move: f.move, x: f.x + f.facing * (mv.projectile.at ?? 0.7), y: f.y + (mv.projectile.y ?? 1), vx: f.facing * mv.projectile.speed, life: mv.projectile.life, left: hits - f.hitsDone + 1 });
    events.push({ type: "projectile", who: i, move: f.move });
    return;
  }
  if (mv.grab) return grabFrame(m, i, mv, inputs, events);
  // Une parade ne frappe qu'en riposte.
  if (mv.counter) return;
  const box = activeBox(f);
  if (!box || !hittable(o)) return;
  // Plusieurs coups : un par tranche des images actives.
  if (Math.floor(k / step) < f.hitsDone || f.hitsDone >= hits) return;
  const top = f.y + 1.8;
  if (o.x + BODY < box.from || o.x - BODY > box.to || o.y > top || o.y + height(o) < f.y) return;
  f.hitsDone++;
  const y = mv.level === "low" ? f.y + 0.4 : f.y + 1.2;
  const om = o.state === "attack" && o.move ? o.def.moves[o.move] : null;
  if (om?.counter && o.t >= om.startup && o.t < om.startup + om.active) return parry(m, (1 - i) as 0 | 1, inputs, events, y);
  applyHit(m, i, mv, f.move, (Math.max(box.from, o.x - BODY) + Math.min(box.to, o.x + BODY)) / 2, y, inputs, events, hits - f.hitsDone + 1, f.y > 0.3);
}

/** Parade : le coup reçu est annulé, l'attaquant reste figé dans son coup et le combattant riposte aussitôt. */
function parry(m: Match, i: 0 | 1, inputs: [number, number], events: MatchEvent[], y: number) {
  const f = m.f[i];
  const a = m.f[1 - i]!;
  const mv = f.def.moves[f.move!];
  a.hitsDone = a.def.moves[a.move!].hits ?? 1;
  f.t = mv.startup + mv.active;
  f.hitsDone = 1;
  f.facing = a.x >= f.x ? 1 : -1;
  m.hitstop = 10;
  events.push({ type: "parry", who: i, x: (f.x + a.x) / 2, y });
  applyHit(m, i, mv, f.move!, (f.x + a.x) / 2, y, inputs, events);
}

/** Projection : saisit à la première image active, tient la victime, puis la jette (de l'autre côté si en arrière). */
function grabFrame(m: Match, i: 0 | 1, mv: Move, inputs: [number, number], events: MatchEvent[]) {
  const f = m.f[i];
  const o = m.f[1 - i]!;
  const k = f.t - mv.startup;
  if (k === 0 && !f.connected && throwable(o) && inThrowRange(f, o)) {
    f.connected = true;
    o.move = null;
    o.crouching = false;
    o.vx = 0;
    setState(o, "thrown");
    o.facing = (-f.facing) as 1 | -1;
    events.push({ type: "grab", who: i });
  }
  if (!f.connected || o.state !== "thrown") return;
  o.x = f.x + f.facing * (BODY * 2 + 0.05);
  if (k < THROW_HOLD) return;
  if (f.move === "throw" && f.throwBack) {
    o.x = f.x - f.facing * (BODY * 2 + 0.05);
    f.facing = (-f.facing) as 1 | -1;
  }
  f.hitsDone++;
  applyHit(m, i, mv, f.move ?? "throw", (f.x + o.x) / 2, 1.1, inputs, events);
}

/** Dégagement : les deux combattants se repoussent, sans dégâts. */
function techThrow(m: Match, victim: 0 | 1, events: MatchEvent[]) {
  const v = m.f[victim];
  const a = m.f[1 - victim]!;
  for (const f of [v, a]) {
    f.move = null;
    f.connected = false;
    setState(f, "block");
    f.stun = 14;
    f.vx = Math.sign(f.x - (f === v ? a.x : v.x) || f.facing * -1) * 1.2 * SLIDE;
  }
  events.push({ type: "tech", who: victim, x: (v.x + a.x) / 2, y: 1.2 });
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
  if (f.state === "hit" || f.state === "block" || f.state === "broken" || f.state === "dizzy" || f.state === "dodge" || f.state === "knockdown") f.vx *= FRICTION;
}

function separate(m: Match) {
  const [a, b] = m.f;
  const dx = b.x - a.x;
  const overlap = BODY * 2 - Math.abs(dx);
  const through = passing(a) || passing(b);
  if (overlap > 0 && Math.abs(a.y - b.y) < 1.6 && !through) {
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
      if (f.state === "hit" || f.state === "block" || f.state === "broken") o.x -= Math.sign(f.x) * out;
    }
  }
  // Le mur a pu ramener l'un sur l'autre : celui qui n'est pas acculé recule de tout le chevauchement.
  const d = b.x - a.x;
  const left = BODY * 2 - Math.abs(d);
  if (left > 0 && Math.abs(a.y - b.y) < 1.6 && !through) {
    const s = Math.sign(d) || 1;
    if (Math.abs(a.x) >= STAGE_HALF) b.x += s * left;
    else a.x -= s * left;
  }
}

function updateStates(m: Match, events: MatchEvent[]) {
  for (const [i, f] of m.f.entries()) {
    f.t++;
    if (f.invuln > 0 && !f.move) f.invuln--;
    if (f.state === "attack" && f.move && f.t >= totalFrames(f.def.moves[f.move])) {
      f.move = null;
      f.invuln = 0;
      setState(f, "idle");
    }
    if (f.state === "jump" && f.move && f.t >= totalFrames(f.def.moves[f.move])) f.move = null;
    if (f.state === "dodge" && f.t >= 18) setState(f, "idle");
    if (f.state === "taunt" && f.t === TAUNT_AT) {
      const o = m.f[1 - i]!;
      o.meter = Math.max(0, o.meter - TAUNT_DRAIN);
      events.push({ type: "taunt", who: i as 0 | 1 });
    }
    if (f.state === "taunt" && f.t >= TAUNT_FRAMES) setState(f, "idle");
    if (f.throwProtect > 0) f.throwProtect--;
    f.freed++;
    if ((f.state === "hit" || f.state === "block" || f.state === "broken") && --f.stun <= 0) {
      setState(f, f.crouching ? "crouch" : "idle");
      f.throwProtect = THROW_PROTECT;
      f.freed = 0;
    }
    if (f.state === "dizzy" && --f.stun <= 0) {
      setState(f, "idle");
      f.dizzy = 0;
      f.throwProtect = THROW_PROTECT;
      f.freed = 0;
    }
    // Jauges : l'étourdissement retombe et la garde se reforme quand on laisse respirer.
    f.sinceHit++;
    f.sinceBlock++;
    if (f.sinceHit > STUN_DECAY_AFTER && f.state !== "dizzy") f.dizzy = Math.max(0, f.dizzy - STUN_DECAY);
    if (f.sinceBlock > GUARD_REGEN_AFTER && f.state !== "block") f.guard = Math.min(GUARD_MAX, f.guard + GUARD_REGEN);
    // Saisie orpheline (lanceur interrompu) : la victime se relève.
    if (f.state === "thrown" && f.t > THROW_HOLD + 20) setState(f, "idle");
    if (f.state === "knockdown" && f.hp > 0 && f.y <= 0 && --f.stun <= 0) {
      f.combo = 0;
      if (f.dizzyPending) startDizzy(f, 0, events, m.f.indexOf(f) as 0 | 1);
      else {
        setState(f, "idle");
        f.invuln = WAKEUP_INVULN;
        f.freed = 0;
      }
    }
    if (actionable(f)) {
      f.combo = 0;
      f.dizzyLock = false;
    }
    if (f.state !== "crouch" && f.state !== "block" && !(f.state === "attack" && f.move && f.def.moves[f.move].level === "low")) f.crouching = false;
    if (f.state !== "knockdown") f.juggle = 0;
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
    const pj = m.f[p.owner].def.moves[p.move].projectile!;
    if (pj.back && p.life === Math.floor(pj.life / 2)) p.vx = -p.vx;
    // Rattrapé au retour.
    const owner = m.f[p.owner];
    if (pj.back && p.life < pj.life / 2 && Math.abs(p.x - owner.x) < BODY) p.life = 0;
  }
  // Deux projectiles qui se croisent s'annulent ; celui d'une furie passe à travers les autres, un renforcé à travers les ordinaires.
  const power = (p: Projectile) => (p.move === "super" ? 2 : m.f[p.owner].def.moves[p.move].ex ? 1 : 0);
  for (const p of list)
    for (const q of list)
      if (p !== q && p.owner !== q.owner && p.life > 0 && q.life > 0 && Math.abs(p.x - q.x) < 0.5) {
        const pp = power(p);
        const qp = power(q);
        if (pp <= qp) p.life = 0;
        if (qp <= pp) q.life = 0;
        events.push({ type: "clash", x: (p.x + q.x) / 2, y: p.y });
      }
  for (const p of list) {
    if (p.life <= 0) continue;
    const o = m.f[1 - p.owner]!;
    const mv = m.f[p.owner].def.moves[p.move];
    if (Math.abs(p.x) > STAGE_HALF + 2) p.life = 0;
    else if (hittable(o) && Math.abs(o.x - p.x) < BODY + mv.projectile!.size / 2 && p.y > o.y + 0.2 && p.y < o.y + height(o) + 0.05) {
      p.life = 0;
      applyHit(m, p.owner, mv, p.move, p.x, p.y, inputs, events, p.left);
    }
  }
  m.projectiles = list.filter((p) => p.life > 0);
}

function endRound(m: Match, loser: 0 | 1 | null, timeout: boolean, events: MatchEvent[]) {
  m.phase = "ko";
  m.phaseT = KO_FRAMES;
  m.projectiles = [];
  m.winner = loser === null ? null : ((1 - loser) as 0 | 1);
  const w = m.winner === null ? null : m.f[m.winner];
  const how: RoundHow = loser === null ? "draw" : w && w.hp >= w.def.health ? "perfect" : timeout ? "time" : m.finisher === "super" ? "super" : "ko";
  m.results.push({ winner: m.winner, how, life: w ? Math.max(0, w.hp) / w.def.health : 0, time: timeout ? 0 : timerSeconds(m) });
  events.push({ type: "ko", loser, timeout, how });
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
      bufferInput(f, inputs[i as 0 | 1], m.frame, false);
      f.prev = inputs[i as 0 | 1];
    });
    return events;
  }

  if (m.phase === "intro") {
    if (m.phaseT === (m.round === 1 ? INTRO_FIRST : INTRO_FRAMES)) events.push({ type: "round", round: m.round, final: m.f.every((f) => f.rounds === ROUNDS_TO_WIN - 1) });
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
  updateStates(m, events);
  m.f.forEach((f, i) => (f.prev = inputs[i as 0 | 1]));

  if (m.phase === "fight" && m.training) train(m);
  else if (m.phase === "fight") {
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
