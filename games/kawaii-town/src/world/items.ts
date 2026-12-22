export type ItemId = "petal" | "flower" | "strawberry" | "mochi" | "ramune" | "dango" | "bento" | "bell" | "omamori" | "fishTreat";
export type ItemCategory = "collecte" | "nourriture" | "quête" | "rare";
export type Rarity = "commun" | "peu commun" | "rare";

export interface ItemDef {
  name: string;
  icon: string;
  category: ItemCategory;
  rarity: Rarity;
  description: string;
  /** Prix d'achat chez Momo ; absent : ne se vend pas en boutique. */
  price?: number;
  /** Prix de revente. */
  sell?: number;
  /** Énergie rendue quand on le mange. */
  energy?: number;
  /** Secondes de turbo quand on le boit. */
  boost?: number;
}

export const ITEMS: Record<ItemId, ItemDef> = {
  petal: { name: "Pétale de sakura", icon: "🌸", category: "collecte", rarity: "commun", description: "Tombé d'un cerisier. Yuki en fait des mochis.", sell: 5 },
  flower: { name: "Fleur des champs", icon: "🌼", category: "collecte", rarity: "commun", description: "Hana les achète pour ses bouquets.", sell: 30 },
  strawberry: { name: "Fraise", icon: "🍓", category: "nourriture", rarity: "commun", description: "Sucrée et juteuse.", sell: 20, energy: 15 },
  mochi: { name: "Sakura mochi", icon: "🍡", category: "nourriture", rarity: "peu commun", description: "Gâteau de riz à la feuille de cerisier.", price: 150, sell: 60, energy: 45 },
  ramune: { name: "Ramune", icon: "🥤", category: "nourriture", rarity: "commun", description: "Limonade pétillante : 20 secondes de turbo.", price: 120, sell: 40, energy: 10, boost: 20 },
  dango: { name: "Dango", icon: "🍢", category: "nourriture", rarity: "commun", description: "Trois boulettes de riz grillées.", price: 90, sell: 30, energy: 30 },
  fishTreat: { name: "Friandise pour chat", icon: "🐟", category: "nourriture", rarity: "commun", description: "Les chats du village en raffolent.", price: 60, sell: 20 },
  bento: { name: "Bento de Kaito", icon: "🍱", category: "quête", rarity: "peu commun", description: "À livrer à Ren, au sanctuaire." },
  bell: { name: "Clochette de Mochi", icon: "🔔", category: "rare", rarity: "rare", description: "Cadeau de Hana : les chats vous reconnaissent." },
  omamori: { name: "Omamori du renard", icon: "🧧", category: "rare", rarity: "rare", description: "Porte-bonheur caché par le renard du sanctuaire." },
};

export const ITEM_IDS = Object.keys(ITEMS) as ItemId[];
export const SHOP: ItemId[] = ["ramune", "dango", "mochi", "fishTreat"];
