import { CHARACTER_PRICES, STARTING_CHARACTERS } from "./characters";
import { FISH_IDS, type FishId } from "./fishing";
import { CROP_IDS, PLOT_COUNT, WATER_HOURS, newPlots, type CropId, type Plot } from "./garden";
import { ITEMS, ITEM_IDS, type ItemId } from "./items";
import { QUEST_IDS, initialQuests, refreshUnlocks, type QuestState } from "./quests";

export const SAVE_VERSION = 1;
export const ENERGY_MAX = 100;
export const STACK_MAX = 99;

/** Tout ce que le joueur retrouve en revenant : sauvegardé tel quel, en JSON. */
export interface Progress {
  v: typeof SAVE_VERSION;
  yen: number;
  energy: number;
  inventory: Partial<Record<ItemId, number>>;
  quests: Record<string, QuestState>;
  /** Objets ramassés aujourd'hui (ils repoussent le lendemain). */
  collected: string[];
  day: number;
  /** Heure de jeu, de 0 à 24. */
  hour: number;
  pos: { x: number; z: number } | null;
  character: number;
  unlocked: number[];
  /** Le chat de Hana suit le joueur. */
  catFollows: boolean;
  plots: Plot[];
  /** Carnet de pêche : prises par espèce. */
  caught: Partial<Record<FishId, number>>;
}

export function newProgress(): Progress {
  return {
    v: SAVE_VERSION,
    yen: 300,
    energy: ENERGY_MAX,
    inventory: {},
    quests: initialQuests(),
    collected: [],
    day: 1,
    hour: 8,
    pos: null,
    character: 0,
    unlocked: [...STARTING_CHARACTERS],
    catFollows: false,
    plots: newPlots(),
    caught: {},
  };
}

export const count = (p: Progress, id: ItemId) => p.inventory[id] ?? 0;

/** Ajoute n objets ; renvoie combien ont vraiment trouvé place (pile limitée à STACK_MAX). */
export function addItem(p: Progress, id: ItemId, n = 1): number {
  const room = Math.max(0, Math.min(n, STACK_MAX - count(p, id)));
  if (room > 0) p.inventory[id] = count(p, id) + room;
  return room;
}

export function removeItem(p: Progress, id: ItemId, n = 1): boolean {
  if (count(p, id) < n) return false;
  const left = count(p, id) - n;
  if (left > 0) p.inventory[id] = left;
  else delete p.inventory[id];
  return true;
}

export type UseResult = { ok: true; energy: number; boost: number } | { ok: false; reason: string };

/** Mange ou boit un objet : rend de l'énergie, parfois du turbo. */
export function useItem(p: Progress, id: ItemId): UseResult {
  const def = ITEMS[id];
  if (!def.energy && !def.boost) return { ok: false, reason: `${def.name} ne se consomme pas.` };
  if (!removeItem(p, id)) return { ok: false, reason: `Plus de ${def.name.toLowerCase()} dans le sac.` };
  const before = p.energy;
  p.energy = Math.min(ENERGY_MAX, p.energy + (def.energy ?? 0));
  return { ok: true, energy: p.energy - before, boost: def.boost ?? 0 };
}

export type TradeResult = { ok: true } | { ok: false; reason: string };

export function buy(p: Progress, id: ItemId, n = 1): TradeResult {
  const price = ITEMS[id].price;
  if (!price) return { ok: false, reason: "Cet objet n'est pas en vente." };
  if (p.yen < price * n) return { ok: false, reason: "Pas assez de yens." };
  if (count(p, id) + n > STACK_MAX) return { ok: false, reason: "Le sac est plein pour cet objet." };
  p.yen -= price * n;
  addItem(p, id, n);
  return { ok: true };
}

export function sell(p: Progress, id: ItemId, n = 1): TradeResult {
  const price = ITEMS[id].sell;
  if (!price) return { ok: false, reason: "Momo n'achète pas cet objet." };
  if (!removeItem(p, id, n)) return { ok: false, reason: "Vous n'en avez pas assez." };
  p.yen += price * n;
  return { ok: true };
}

export function buyCharacter(p: Progress, index: number): TradeResult {
  const price = CHARACTER_PRICES[index];
  if (price === undefined || p.unlocked.includes(index)) return { ok: false, reason: "Personnage déjà disponible." };
  if (p.yen < price) return { ok: false, reason: "Pas assez de yens." };
  p.yen -= price;
  p.unlocked.push(index);
  return { ok: true };
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/**
 * Relit une sauvegarde : tout champ invalide reprend sa valeur par défaut, une version plus ancienne est migrée.
 * Une sauvegarde illisible ou d'une version future renvoie null.
 */
export function parseSave(raw: string | null): Progress | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (d.v !== SAVE_VERSION) return null;
  const p = newProgress();
  if (isNum(d.yen)) p.yen = Math.max(0, Math.floor(d.yen));
  if (isNum(d.energy)) p.energy = Math.max(0, Math.min(ENERGY_MAX, d.energy));
  if (d.inventory && typeof d.inventory === "object")
    for (const id of ITEM_IDS) {
      const n = (d.inventory as Record<string, unknown>)[id];
      if (isNum(n) && n > 0) p.inventory[id] = Math.min(STACK_MAX, Math.floor(n));
    }
  if (d.quests && typeof d.quests === "object")
    for (const id of QUEST_IDS) {
      const q = (d.quests as Record<string, unknown>)[id] as QuestState | undefined;
      if (q && ["locked", "available", "active", "done"].includes(q.status) && isNum(q.step)) p.quests[id] = { status: q.status, step: q.step, count: isNum(q.count) ? q.count : 0 };
    }
  if (Array.isArray(d.collected)) p.collected = d.collected.filter((c): c is string => typeof c === "string").slice(0, 2000);
  if (isNum(d.day)) p.day = Math.max(1, Math.floor(d.day));
  if (isNum(d.hour)) p.hour = ((d.hour % 24) + 24) % 24;
  const pos = d.pos as { x?: unknown; z?: unknown } | null;
  if (pos && isNum(pos.x) && isNum(pos.z)) p.pos = { x: pos.x, z: pos.z };
  if (Array.isArray(d.unlocked)) p.unlocked = [...new Set([...STARTING_CHARACTERS, ...d.unlocked.filter((i): i is number => isNum(i) && i >= 0 && i < 12)])];
  if (isNum(d.character) && p.unlocked.includes(d.character)) p.character = d.character;
  p.catFollows = d.catFollows === true;
  if (Array.isArray(d.plots))
    d.plots.slice(0, PLOT_COUNT).forEach((raw: unknown, i) => {
      const o = (raw ?? {}) as Record<string, unknown>;
      if (!CROP_IDS.includes(o.crop as CropId)) return;
      p.plots[i] = { crop: o.crop as CropId, growth: isNum(o.growth) ? Math.max(0, o.growth) : 0, water: isNum(o.water) ? Math.max(0, Math.min(WATER_HOURS, o.water)) : 0 };
    });
  if (d.caught && typeof d.caught === "object")
    for (const id of FISH_IDS) {
      const n = (d.caught as Record<string, unknown>)[id];
      if (isNum(n) && n > 0) p.caught[id] = Math.floor(n);
    }
  // Missions ajoutées depuis la sauvegarde : débloquées si leurs prérequis sont faits.
  refreshUnlocks(p);
  return p;
}
