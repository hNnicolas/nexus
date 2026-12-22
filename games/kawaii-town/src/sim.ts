/** Simulation de Kawaii Town : une journée de matsuri dans la ville, sur une grille praticable. Aucune dépendance au rendu. */

export const SIM_HZ = 60;
const DT = 1 / SIM_HZ;
export const GAME_SECONDS = 240;
/** La journée va de 10 h à 19 h, heure du feu d'artifice. */
export const DAY_START_HOUR = 10;
export const DAY_END_HOUR = 19;
const WALK_SPEED = 4.4;
const RUN_SPEED = 7.4;
const BOOST_SPEED = 10;
const TURN_RATE = 12;
const PICKUP_RADIUS = 1.2;
const STALL_RADIUS = 3.2;
const STAMP_RADIUS = 3;
const VENDING_RADIUS = 1.8;
export const CARRY_MAX = 6;
const RESPAWN_TICKS = 10 * SIM_HZ;
const BOOST_TICKS = 7 * SIM_HZ;
const BOOST_COOLDOWN_TICKS = 18 * SIM_HZ;
const NEXT_ORDER_TICKS = 3 * SIM_HZ;
/** Nombre de stands qui attendent une commande en même temps. */
export const MAX_ACTIVE = 3;
/** Multiplicateur selon la série de services à temps en cours. */
export const COMBO_STEPS = [1, 1.5, 2, 2.5, 3] as const;
/** Rush de midi : entre ces fractions de la journée, les gains sont multipliés. */
export const RUSH = { from: 0.3, to: 0.45, bonus: 1.5 } as const;
export const STAMP_YEN = 300;
/** Recette visée pour une, deux et trois étoiles. */
export const GOALS = [2500, 5000, 8000] as const;

export type Treat = "strawberry" | "avocado" | "ramen" | "takoyaki";
export const TREATS: readonly Treat[] = ["strawberry", "avocado", "ramen", "takoyaki"];
export const TREAT_NAMES: Record<Treat, string> = { strawberry: "Fraise", avocado: "Avocat", ramen: "Bol de ramen", takoyaki: "Takoyaki" };
export const TREAT_YEN: Record<Treat, number> = { strawberry: 100, avocado: 120, ramen: 180, takoyaki: 150 };

export type StallId = "truck" | "yatai" | "kakigori" | "kawazuya" | "inakaya";
export const STALL_NAMES: Record<StallId, string> = {
  truck: "Food truck",
  yatai: "Yatai",
  kakigori: "Stand de kakigōri",
  kawazuya: "Restaurant Kawazuya",
  inakaya: "Soba Inakaya",
};

export type StampId = "hachiko" | "torii" | "pagoda" | "kawazuya" | "neon";
export const STAMP_NAMES: Record<StampId, string> = {
  hachiko: "Statue de Hachikō",
  torii: "Grand torii",
  pagoda: "Pagode",
  kawazuya: "Canal de la vieille ville",
  neon: "Carrefour des néons",
};

/** Zones praticables, échantillonnées en cases carrées au-dessus du décor. */
export interface WalkGrid {
  minX: number;
  minZ: number;
  cell: number;
  cols: number;
  rows: number;
  /** 1 si la case est praticable. */
  walk: Uint8Array;
  /** Hauteur du sol dans la case. */
  height: Float32Array;
}

export interface Input {
  /** Direction souhaitée dans le plan du sol (repère monde), longueur ≤ 1. */
  x: number;
  z: number;
  run: boolean;
}

export const IDLE: Input = { x: 0, z: 0, run: false };

export interface Player {
  x: number;
  z: number;
  y: number;
  /** Cap (radians) : 0 regarde vers +z. */
  heading: number;
  speed: number;
  carried: Treat[];
}

export interface Item {
  id: number;
  treat: Treat;
  x: number;
  z: number;
  y: number;
  /** Tick à partir duquel l'objet est de nouveau là ; 0 s'il est disponible. */
  readyTick: number;
}

export type Order = Record<Treat, number>;

export interface Stall {
  id: StallId;
  x: number;
  z: number;
  order: Order | null;
  /** Patience totale et restante de la commande en cours, en ticks. */
  patience: number;
  left: number;
  /** Tick avant lequel le stand ne reprend pas de commande. */
  restUntil: number;
}

export interface Stamp {
  id: StampId;
  x: number;
  z: number;
  taken: boolean;
}

export type TownEvent =
  | { type: "pickup"; treat: Treat }
  | { type: "full" }
  | { type: "delivered"; stall: StallId; yen: number; tip: number; multiplier: number; rush: boolean }
  | { type: "expired"; stall: StallId }
  | { type: "order"; stall: StallId; order: Order }
  | { type: "stamp"; stamp: StampId; yen: number }
  | { type: "star"; stars: number }
  | { type: "rush"; on: boolean }
  | { type: "boost" }
  | { type: "end"; yen: number; stars: number };

export interface Town {
  readonly grid: WalkGrid;
  readonly player: Player;
  readonly items: readonly Item[];
  readonly stalls: readonly Stall[];
  readonly stamps: readonly Stamp[];
  readonly vending: readonly { x: number; z: number }[];
  readonly tick: number;
  readonly yen: number;
  readonly delivered: number;
  readonly missed: number;
  /** Services à temps d'affilée. */
  readonly combo: number;
  readonly boostTicks: number;
  readonly boostReadyTick: number;
  readonly finished: boolean;
  multiplier(): number;
  stars(): number;
  /** Avancement de la journée, de 0 à 1. */
  progress(): number;
  rush(): boolean;
  secondsLeft(): number;
  step(input: Input): void;
  takeEvents(): TownEvent[];
}

export interface TownOptions {
  grid: WalkGrid;
  spawn: { x: number; z: number };
  stalls: readonly { id: StallId; x: number; z: number }[];
  stamps: readonly { id: StampId; x: number; z: number }[];
  vending: readonly { x: number; z: number }[];
  /** Emplacements possibles des friandises ; chacun en reçoit une. */
  spots: readonly { x: number; z: number }[];
  seed?: number;
  seconds?: number;
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function cellOf(grid: WalkGrid, x: number, z: number): number {
  const c = Math.floor((x - grid.minX) / grid.cell);
  const r = Math.floor((z - grid.minZ) / grid.cell);
  if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows) return -1;
  return r * grid.cols + c;
}

export function walkable(grid: WalkGrid, x: number, z: number): boolean {
  const i = cellOf(grid, x, z);
  return i >= 0 && grid.walk[i] === 1;
}

export function groundAt(grid: WalkGrid, x: number, z: number): number {
  const i = cellOf(grid, x, z);
  return i >= 0 ? grid.height[i]! : 0;
}

export function orderSize(order: Order): number {
  return TREATS.reduce((n, t) => n + order[t], 0);
}

export function orderYen(order: Order): number {
  return TREATS.reduce((n, t) => n + order[t] * TREAT_YEN[t], 0);
}

export function starsFor(yen: number): number {
  return GOALS.filter((g) => yen >= g).length;
}

/** Heure affichée pour une avancée de journée donnée, au quart d'heure. */
export function clockAt(progress: number): string {
  const minutes = Math.floor((DAY_START_HOUR * 60 + progress * (DAY_END_HOUR - DAY_START_HOUR) * 60) / 15) * 15;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
}

const emptyOrder = (): Order => ({ strawberry: 0, avocado: 0, ramen: 0, takoyaki: 0 });

export function createTown(opts: TownOptions): Town {
  const { grid } = opts;
  const rand = mulberry32(opts.seed ?? 1);
  const totalTicks = (opts.seconds ?? GAME_SECONDS) * SIM_HZ;
  const player: Player = { x: opts.spawn.x, z: opts.spawn.z, y: groundAt(grid, opts.spawn.x, opts.spawn.z), heading: 0, speed: 0, carried: [] };
  // Les friandises en parts égales, réparties au hasard sur les emplacements.
  const items: Item[] = opts.spots.map((p, i) => ({ id: i, treat: TREATS[i % TREATS.length]!, x: p.x, z: p.z, y: groundAt(grid, p.x, p.z), readyTick: 0 }));
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const t = items[i]!.treat;
    items[i]!.treat = items[j]!.treat;
    items[j]!.treat = t;
  }
  const stalls: Stall[] = opts.stalls.map((s) => ({ ...s, order: null, patience: 0, left: 0, restUntil: 0 }));
  const stamps: Stamp[] = opts.stamps.map((s) => ({ ...s, taken: false }));
  let tick = 0;
  let yen = 0;
  let delivered = 0;
  let missed = 0;
  let combo = 0;
  let boostTicks = 0;
  let boostReadyTick = 0;
  let finished = false;
  let wasRush = false;
  let events: TownEvent[] = [];
  /** Le premier stand ouvre tout de suite, les suivants s'ajoutent toutes les 6 s. */
  let nextOpenTick = 1;
  const progress = () => Math.min(1, tick / totalTicks);
  const rush = () => progress() >= RUSH.from && progress() < RUSH.to;
  const multiplier = () => COMBO_STEPS[Math.min(combo, COMBO_STEPS.length - 1)]!;

  const earn = (amount: number) => {
    const before = starsFor(yen);
    yen += amount;
    const after = starsFor(yen);
    if (after > before) events.push({ type: "star", stars: after });
  };

  /** Commandes de 1 à 4 friandises, plus grosses au fil de la journée ; la patience suit la taille et la distance. */
  const openOrder = (stall: Stall) => {
    const p = progress();
    const size = Math.min(4, 1 + Math.floor(p * 3 + rand() * 1.5));
    const order = emptyOrder();
    for (let i = 0; i < size; i++) order[TREATS[Math.floor(rand() * TREATS.length)]!]++;
    const far = Math.hypot(stall.x - player.x, stall.z - player.z) / RUN_SPEED;
    stall.order = order;
    stall.patience = Math.round((24 + size * 10 + far * 1.2 - p * 8) * SIM_HZ);
    stall.left = stall.patience;
    events.push({ type: "order", stall: stall.id, order: { ...order } });
  };

  const move = (input: Input) => {
    const len = Math.hypot(input.x, input.z);
    const top = boostTicks > 0 ? BOOST_SPEED : input.run ? RUN_SPEED : WALK_SPEED;
    const target = len > 0.05 ? top * Math.min(1, len) : 0;
    player.speed += (target - player.speed) * Math.min(1, DT * 10);
    if (len > 0.05) {
      const want = Math.atan2(input.x, input.z);
      const delta = Math.atan2(Math.sin(want - player.heading), Math.cos(want - player.heading));
      player.heading += Math.max(-TURN_RATE * DT, Math.min(TURN_RATE * DT, delta));
    }
    if (player.speed < 0.01) return;
    const dx = Math.sin(player.heading) * player.speed * DT;
    const dz = Math.cos(player.heading) * player.speed * DT;
    // Glissement le long des obstacles : chaque axe est essayé séparément.
    if (walkable(grid, player.x + dx, player.z + dz)) {
      player.x += dx;
      player.z += dz;
    } else if (walkable(grid, player.x + dx, player.z)) player.x += dx;
    else if (walkable(grid, player.x, player.z + dz)) player.z += dz;
    else player.speed = 0;
    player.y = groundAt(grid, player.x, player.z);
  };

  const count = (treat: Treat) => player.carried.reduce((n, t) => n + (t === treat ? 1 : 0), 0);
  /** On ne ramasse que ce qu'une commande ouverte réclame encore : pas de sac rempli d'inutile. */
  const wanted = (treat: Treat) => stalls.reduce((n, s) => n + (s.order?.[treat] ?? 0), 0) > count(treat);
  const near = (p: { x: number; z: number }, r: number) => Math.hypot(p.x - player.x, p.z - player.z) < r;

  return {
    grid,
    player,
    items,
    stalls,
    stamps,
    vending: opts.vending,
    get tick() {
      return tick;
    },
    get yen() {
      return yen;
    },
    get delivered() {
      return delivered;
    },
    get missed() {
      return missed;
    },
    get combo() {
      return combo;
    },
    get boostTicks() {
      return boostTicks;
    },
    get boostReadyTick() {
      return boostReadyTick;
    },
    get finished() {
      return finished;
    },
    multiplier,
    stars: () => starsFor(yen),
    progress,
    rush,
    secondsLeft: () => Math.max(0, Math.ceil((totalTicks - tick) / SIM_HZ)),
    step(input) {
      if (finished) return;
      tick++;
      if (boostTicks > 0) boostTicks--;
      move(input);

      if (rush() !== wasRush) {
        wasRush = rush();
        events.push({ type: "rush", on: wasRush });
      }

      if (tick >= boostReadyTick && opts.vending.some((v) => near(v, VENDING_RADIUS))) {
        boostTicks = BOOST_TICKS;
        boostReadyTick = tick + BOOST_COOLDOWN_TICKS;
        events.push({ type: "boost" });
      }

      for (const stamp of stamps) {
        if (stamp.taken || !near(stamp, STAMP_RADIUS)) continue;
        stamp.taken = true;
        events.push({ type: "stamp", stamp: stamp.id, yen: STAMP_YEN });
        earn(STAMP_YEN);
      }

      for (const item of items) {
        if (item.readyTick > tick || !near(item, PICKUP_RADIUS) || !wanted(item.treat)) continue;
        if (player.carried.length >= CARRY_MAX) {
          events.push({ type: "full" });
          continue;
        }
        player.carried.push(item.treat);
        item.readyTick = tick + RESPAWN_TICKS;
        events.push({ type: "pickup", treat: item.treat });
      }

      for (const stall of stalls) {
        const order = stall.order;
        if (!order) continue;
        if (TREATS.every((t) => count(t) >= order[t]) && near(stall, STALL_RADIUS)) {
          const mult = multiplier() * (rush() ? RUSH.bonus : 1);
          // Pourboire : jusqu'à 150 ¥ selon la patience restante.
          const tip = Math.round((stall.left / stall.patience) * 150);
          const amount = Math.round(orderYen(order) * mult) + tip;
          delivered++;
          combo++;
          for (const t of TREATS) for (let k = 0; k < order[t]; k++) player.carried.splice(player.carried.indexOf(t), 1);
          events.push({ type: "delivered", stall: stall.id, yen: amount, tip, multiplier: mult, rush: rush() });
          earn(amount);
          stall.order = null;
          stall.restUntil = tick + NEXT_ORDER_TICKS * 3;
          nextOpenTick = Math.max(nextOpenTick, tick + NEXT_ORDER_TICKS);
          continue;
        }
        if (--stall.left <= 0) {
          missed++;
          combo = 0;
          events.push({ type: "expired", stall: stall.id });
          stall.order = null;
          stall.restUntil = tick + NEXT_ORDER_TICKS * 3;
          nextOpenTick = Math.max(nextOpenTick, tick + NEXT_ORDER_TICKS);
        }
      }

      // Un stand libre au hasard reprend une commande, sans dépasser MAX_ACTIVE.
      if (tick >= nextOpenTick && stalls.filter((s) => s.order).length < MAX_ACTIVE) {
        const free = stalls.filter((s) => !s.order && s.restUntil <= tick);
        if (free.length) {
          openOrder(free[Math.floor(rand() * free.length)]!);
          nextOpenTick = tick + 6 * SIM_HZ;
        }
      }

      if (tick >= totalTicks) {
        finished = true;
        events.push({ type: "end", yen, stars: starsFor(yen) });
      }
    },
    takeEvents() {
      const out = events;
      events = [];
      return out;
    },
  };
}
