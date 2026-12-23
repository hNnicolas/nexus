export type ItemId =
  | "petal"
  | "flower"
  | "strawberry"
  | "mochi"
  | "ramune"
  | "dango"
  | "bento"
  | "bell"
  | "omamori"
  | "fishTreat"
  | "rod"
  | "seedTurnip"
  | "seedCarrot"
  | "seedPumpkin"
  | "turnip"
  | "carrot"
  | "pumpkin"
  | "medaka"
  | "koi"
  | "goldKoi";
export type ItemCategory = "collecte" | "nourriture" | "potager" | "pêche" | "quête" | "rare";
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
  fishTreat: { name: "Friandise pour chat", icon: "🥫", category: "nourriture", rarity: "commun", description: "Les chats du village en raffolent.", price: 60, sell: 20 },
  rod: { name: "Canne à pêche", icon: "🎣", category: "pêche", rarity: "peu commun", description: "Pour pêcher dans l'étang du sanctuaire.", price: 250 },
  medaka: { name: "Medaka", icon: "🐟", category: "pêche", rarity: "commun", description: "Petit poisson argenté des rizières.", sell: 30 },
  koi: { name: "Carpe koï", icon: "🎏", category: "pêche", rarity: "peu commun", description: "Rouge et blanche, la fierté de l'étang.", sell: 90 },
  goldKoi: { name: "Koï dorée", icon: "🐠", category: "pêche", rarity: "rare", description: "On dit qu'elle exauce les vœux. Plus facile à pêcher la nuit.", sell: 400 },
  seedTurnip: { name: "Graines de navet", icon: "🌱", category: "potager", rarity: "commun", description: "Pousse en 6 heures dans une terre arrosée.", price: 20 },
  seedCarrot: { name: "Graines de carotte", icon: "🌱", category: "potager", rarity: "commun", description: "Pousse en 10 heures dans une terre arrosée.", price: 30 },
  seedPumpkin: { name: "Graine de potiron", icon: "🌰", category: "potager", rarity: "peu commun", description: "Pousse en 20 heures : pensez à arroser deux fois.", price: 80 },
  turnip: { name: "Navet", icon: "🥬", category: "potager", rarity: "commun", description: "Croquant, il fait une soupe miso parfaite.", sell: 45, energy: 20 },
  carrot: { name: "Carotte", icon: "🥕", category: "potager", rarity: "commun", description: "Sucrée et bien orange.", sell: 70, energy: 25 },
  pumpkin: { name: "Potiron", icon: "🎃", category: "potager", rarity: "peu commun", description: "Énorme ! Momo le rachète un bon prix.", sell: 220 },
  bento: { name: "Bento de Kaito", icon: "🍱", category: "quête", rarity: "peu commun", description: "À livrer à Ren, au sanctuaire." },
  bell: { name: "Clochette de Mochi", icon: "🔔", category: "rare", rarity: "rare", description: "Cadeau de Hana : les chats vous reconnaissent." },
  omamori: { name: "Omamori du renard", icon: "🧧", category: "rare", rarity: "rare", description: "Porte-bonheur caché par le renard du sanctuaire." },
};

export const ITEM_IDS = Object.keys(ITEMS) as ItemId[];
export const SHOP: ItemId[] = ["ramune", "dango", "mochi", "fishTreat", "seedTurnip", "seedCarrot", "seedPumpkin", "rod"];
