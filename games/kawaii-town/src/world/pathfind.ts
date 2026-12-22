import { cellOf, type WalkGrid } from "../sim";

type Point = { x: number; z: number };

/** Tas binaire minimal sur des index de cases, triés par coût estimé. */
class Heap {
  private items: number[] = [];
  constructor(private readonly score: Float32Array) {}
  get size() {
    return this.items.length;
  }
  push(i: number) {
    const a = this.items;
    a.push(i);
    let k = a.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (this.score[a[p]!]! <= this.score[i]!) break;
      a[k] = a[p]!;
      k = p;
    }
    a[k] = i;
  }
  pop(): number {
    const a = this.items;
    const top = a[0]!;
    const last = a.pop()!;
    if (!a.length) return top;
    const s = this.score;
    let k = 0;
    for (;;) {
      const l = 2 * k + 1;
      if (l >= a.length) break;
      const r = l + 1;
      const c = r < a.length && s[a[r]!]! < s[a[l]!]! ? r : l;
      if (s[a[c]!]! >= s[last]!) break;
      a[k] = a[c]!;
      k = c;
    }
    a[k] = last;
    return top;
  }
}

/** Case praticable la plus proche d'un point (recherche en spirale), pour poser PNJ et animaux sur le sol. */
export function nearestWalkable(grid: WalkGrid, p: Point, radius = 12): Point | null {
  for (let r = 0; r <= radius; r += grid.cell)
    for (let a = 0; a < 16; a++) {
      const x = p.x + Math.cos((a / 16) * Math.PI * 2) * r;
      const z = p.z + Math.sin((a / 16) * Math.PI * 2) * r;
      const i = cellOf(grid, x, z);
      if (i >= 0 && grid.walk[i] === 1) return { x, z };
      if (r === 0) break;
    }
  return null;
}

/** Ligne droite entièrement praticable entre deux points. */
export function clearLine(grid: WalkGrid, a: Point, b: Point): boolean {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  const n = Math.ceil(d / (grid.cell * 0.7));
  for (let k = 1; k < n; k++) {
    const i = cellOf(grid, a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n);
    if (i < 0 || grid.walk[i] !== 1) return false;
  }
  return true;
}

/**
 * A* sur la grille praticable, en 8-connexité sans couper les angles ; le chemin est ensuite lissé par lignes de vue.
 * Renvoie null si la destination est inaccessible ou au-delà de `maxNodes` cases explorées.
 */
export function findPath(grid: WalkGrid, from: Point, to: Point, maxNodes = 60000): Point[] | null {
  const start = cellOf(grid, from.x, from.z);
  const goal = cellOf(grid, to.x, to.z);
  if (start < 0 || goal < 0 || grid.walk[goal] !== 1) return null;
  if (clearLine(grid, from, to)) return [to];
  const n = grid.cols * grid.rows;
  const g = new Float32Array(n).fill(Infinity);
  const f = new Float32Array(n).fill(Infinity);
  const came = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const gc = goal % grid.cols;
  const gr = Math.floor(goal / grid.cols);
  const h = (i: number) => {
    const dx = Math.abs((i % grid.cols) - gc);
    const dz = Math.abs(Math.floor(i / grid.cols) - gr);
    return Math.max(dx, dz) + 0.414 * Math.min(dx, dz);
  };
  const open = new Heap(f);
  g[start] = 0;
  f[start] = h(start);
  open.push(start);
  let explored = 0;
  while (open.size) {
    const cur = open.pop();
    if (cur === goal) break;
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (++explored > maxNodes) return null;
    const c = cur % grid.cols;
    const r = Math.floor(cur / grid.cols);
    for (let dr = -1; dr <= 1; dr++)
      for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const nc = c + dc;
        const nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= grid.cols || nr >= grid.rows) continue;
        const ni = nr * grid.cols + nc;
        if (grid.walk[ni] !== 1 || closed[ni]) continue;
        if (dr && dc && (grid.walk[r * grid.cols + nc] !== 1 || grid.walk[nr * grid.cols + c] !== 1)) continue;
        const cost = g[cur]! + (dr && dc ? 1.414 : 1);
        if (cost >= g[ni]!) continue;
        g[ni] = cost;
        f[ni] = cost + h(ni);
        came[ni] = cur;
        open.push(ni);
      }
  }
  if (came[goal] === -1) return null;
  const raw: Point[] = [];
  for (let i = goal; i !== start && i !== -1; i = came[i]!)
    raw.push({ x: grid.minX + ((i % grid.cols) + 0.5) * grid.cell, z: grid.minZ + (Math.floor(i / grid.cols) + 0.5) * grid.cell });
  raw.reverse();
  raw[raw.length - 1] = to;
  // Lissage : on garde un point seulement quand la ligne de vue depuis le précédent est coupée.
  const path: Point[] = [];
  let anchor = from;
  for (let k = 0; k < raw.length; k++) {
    const next = raw[k + 1];
    if (!next || !clearLine(grid, anchor, next)) {
      path.push(raw[k]!);
      anchor = raw[k]!;
    }
  }
  return path;
}
