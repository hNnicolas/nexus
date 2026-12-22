/** Simulation de Kawaii Town : rush street food sur une grille praticable. Aucune dépendance au rendu. */

export const SIM_HZ = 60;
const DT = 1 / SIM_HZ;
export const GAME_SECONDS = 180;
const WALK_SPEED = 4.2;
const RUN_SPEED = 7;
const BOOST_SPEED = 9.5;
const TURN_RATE = 12;
const PICKUP_RADIUS = 1.1;
const STALL_RADIUS = 3;
const VENDING_RADIUS = 1.8;
export const CARRY_MAX = 6;
const RESPAWN_TICKS = 8 * SIM_HZ;
const BOOST_TICKS = 6 * SIM_HZ;
const BOOST_COOLDOWN_TICKS = 20 * SIM_HZ;
const NEXT_ORDER_TICKS = 4 * SIM_HZ;
/** Multiplicateur selon la série de livraisons à temps en cours. */
export const COMBO_STEPS = [1, 1.5, 2, 2.5, 3] as const;

export type Treat = "strawberry" | "avocado" | "ramen" | "takoyaki";
export const TREATS: readonly Treat[] = ["strawberry", "avocado", "ramen", "takoyaki"];
export const TREAT_NAMES: Record<Treat, string> = { strawberry: "Fraise", avocado: "Avocat", ramen: "Bol de ramen", takoyaki: "Takoyaki" };

export type StallId = "truck" | "yatai" | "kakigori";
export const STALL_NAMES: Record<StallId, string> = { truck: "Food truck", yatai: "Yatai", kakigori: "Stand de kakigōri" };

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
  /** Tick d'arrivée de la prochaine commande quand le stand est libre. */
  nextTick: number;
}

export type TownEvent =
  | { type: "pickup"; treat: Treat }
  | { type: "full" }
  | { type: "delivered"; stall: StallId; points: number; tip: number; multiplier: number }
  | { type: "expired"; stall: StallId }
  | { type: "order"; stall: StallId; order: Order }
  | { type: "boost" }
  | { type: "end"; score: number };

export interface Town {
  readonly grid: WalkGrid;
  readonly player: Player;
  readonly items: readonly Item[];
  readonly stalls: readonly Stall[];
  readonly vending: { x: number; z: number };
  readonly tick: number;
  readonly score: number;
  readonly delivered: number;
  readonly missed: number;
  /** Livraisons à temps d'affilée. */
  readonly combo: number;
  readonly boostTicks: number;
  readonly boostReadyTick: number;
  readonly finished: boolean;
  multiplier(): number;
  secondsLeft(): number;
  step(input: Input): void;
  takeEvents(): TownEvent[];
}

export interface TownOptions {
  grid: WalkGrid;
  spawn: { x: number; z: number };
  stalls: readonly { id: StallId; x: number; z: number }[];
  vending: { x: number; z: number };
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
  // Les stands ouvrent l'un après l'autre pour laisser le temps de prendre ses repères.
  const stalls: Stall[] = opts.stalls.map((s, i) => ({ ...s, order: null, patience: 0, left: 0, nextTick: 1 + i * 6 * SIM_HZ }));
  let tick = 0;
  let score = 0;
  let delivered = 0;
  let missed = 0;
  let combo = 0;
  let boostTicks = 0;
  let boostReadyTick = 0;
  let finished = false;
  let events: TownEvent[] = [];
  const multiplier = () => COMBO_STEPS[Math.min(combo, COMBO_STEPS.length - 1)]!;

  /** Commandes de 1 à 4 friandises, plus grosses au fil de la partie ; la patience suit la taille. */
  const openOrder = (stall: Stall) => {
    const progress = tick / totalTicks;
    const size = Math.min(4, 1 + Math.floor(progress * 3 + rand() * 1.4));
    const order = emptyOrder();
    for (let i = 0; i < size; i++) order[TREATS[Math.floor(rand() * TREATS.length)]!]++;
    stall.order = order;
    stall.patience = Math.round((22 + size * 9 - progress * 8) * SIM_HZ);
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

  return {
    grid,
    player,
    items,
    stalls,
    vending: opts.vending,
    get tick() {
      return tick;
    },
    get score() {
      return score;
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
    secondsLeft: () => Math.max(0, Math.ceil((totalTicks - tick) / SIM_HZ)),
    step(input) {
      if (finished) return;
      tick++;
      if (boostTicks > 0) boostTicks--;
      move(input);

      if (tick >= boostReadyTick && Math.hypot(opts.vending.x - player.x, opts.vending.z - player.z) < VENDING_RADIUS) {
        boostTicks = BOOST_TICKS;
        boostReadyTick = tick + BOOST_COOLDOWN_TICKS;
        events.push({ type: "boost" });
      }

      for (const item of items) {
        if (item.readyTick > tick) continue;
        if (Math.hypot(item.x - player.x, item.z - player.z) > PICKUP_RADIUS) continue;
        if (!wanted(item.treat)) continue;
        if (player.carried.length >= CARRY_MAX) {
          events.push({ type: "full" });
          continue;
        }
        player.carried.push(item.treat);
        item.readyTick = tick + RESPAWN_TICKS;
        events.push({ type: "pickup", treat: item.treat });
      }

      for (const stall of stalls) {
        if (!stall.order) {
          if (tick >= stall.nextTick) openOrder(stall);
          continue;
        }
        const order = stall.order;
        const ready = TREATS.every((t) => count(t) >= order[t]);
        if (ready && Math.hypot(stall.x - player.x, stall.z - player.z) < STALL_RADIUS) {
          const mult = multiplier();
          // Pourboire : jusqu'à 100 points selon la patience restante.
          const tip = Math.round((stall.left / stall.patience) * 100);
          const points = Math.round(orderSize(order) * 100 * mult) + tip;
          score += points;
          delivered++;
          combo++;
          for (const t of TREATS) for (let k = 0; k < order[t]; k++) player.carried.splice(player.carried.indexOf(t), 1);
          events.push({ type: "delivered", stall: stall.id, points, tip, multiplier: mult });
          stall.order = null;
          stall.nextTick = tick + NEXT_ORDER_TICKS;
          continue;
        }
        if (--stall.left <= 0) {
          missed++;
          combo = 0;
          events.push({ type: "expired", stall: stall.id });
          stall.order = null;
          stall.nextTick = tick + NEXT_ORDER_TICKS;
        }
      }

      if (tick >= totalTicks) {
        finished = true;
        events.push({ type: "end", score });
      }
    },
    takeEvents() {
      const out = events;
      events = [];
      return out;
    },
  };
}
