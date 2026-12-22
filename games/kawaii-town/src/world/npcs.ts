import { QUESTS, QUEST_IDS, currentStep, type NpcId } from "./quests";
import type { Progress } from "./progress";

type Spot = { x: number; z: number };

export interface NpcDef {
  name: string;
  role: string;
  /** Personnage du pack Mini Characters. */
  character: number;
  personality: string;
  /** Poste de travail en journée, place animée le soir, maison la nuit (le PNJ y disparaît). */
  work: Spot;
  evening: Spot;
  home: Spot;
  chatter: string[];
}

export const NPCS: Record<NpcId, NpcDef> = {
  momo: {
    name: "Momo",
    role: "marchande",
    character: 1,
    personality: "bavarde et commerçante",
    work: { x: -6, z: -29 },
    evening: { x: 2, z: -30 },
    home: { x: -14, z: -44 },
    chatter: ["Ramune bien fraîche, dango tout chauds !", "Je rachète vos fleurs et vos pétales, pensez-y.", "Le métro passe toutes les trente-six secondes, réglé comme une horloge."],
  },
  hana: {
    name: "Hana",
    role: "fleuriste",
    character: 4,
    personality: "douce et rêveuse",
    work: { x: -6, z: 30 },
    evening: { x: 0, z: 34 },
    home: { x: -20, z: 44 },
    chatter: ["Les cerisiers ne fleurissent qu'une semaine, il faut en profiter.", "Les érables du sanctuaire rougissent déjà.", "Mochi dort dans ma vitrine quand il fait beau."],
  },
  kaito: {
    name: "Kaito",
    role: "cuisinier du yatai",
    character: 9,
    personality: "énergique et généreux",
    work: { x: 8, z: 28 },
    evening: { x: 6, z: 32 },
    home: { x: 20, z: 44 },
    chatter: ["Un bon ramen, c'est un bouillon qui a mijoté toute la nuit.", "Mes takoyaki sont les meilleurs du village, demandez à n'importe qui !", "Le rush de midi, c'est mon moment préféré."],
  },
  yuki: {
    name: "Yuki",
    role: "patronne du café Kawazuya",
    character: 3,
    personality: "calme et attentionnée",
    work: { x: 44, z: -33 },
    evening: { x: 48, z: -38 },
    home: { x: 56, z: -44 },
    chatter: ["Un thé matcha ? La maison offre le sourire.", "Le canal de la vieille ville est magnifique au coucher du soleil.", "Je ferme quand les lanternes s'allument."],
  },
  ren: {
    name: "Ren",
    role: "gardien du sanctuaire",
    character: 10,
    personality: "sage et un peu distrait",
    work: { x: -10, z: 90 },
    evening: { x: 0, z: 60 },
    home: { x: 18, z: 92 },
    chatter: ["Le torii marque l'entrée du monde des esprits.", "Écoutez la cloche : elle sonne pour ceux qui ont un vœu.", "Les renards sont les messagers du sanctuaire."],
  },
};

export const NPC_IDS = Object.keys(NPCS) as NpcId[];

/** Où doit se trouver le PNJ à cette heure ; null : il dort chez lui. */
export function scheduleSpot(def: NpcDef, hour: number): { spot: Spot; visible: boolean } {
  if (hour >= 7.5 && hour < 19) return { spot: def.work, visible: true };
  if (hour >= 19 && hour < 22) return { spot: def.evening, visible: true };
  return { spot: def.home, visible: false };
}

/** Répliques du PNJ selon l'avancée des missions, lues avant que la conversation ne les fasse avancer. */
export function npcLines(p: Progress, npc: NpcId, salt: number): string[] {
  for (const id of QUEST_IDS) {
    const q = p.quests[id]!;
    if (q.status === "available" && QUESTS[id].giver === npc) return QUESTS[id].intro;
    const step = currentStep(p, id);
    if (!step) continue;
    if (id === "welcome" && step.kind === "talk" && step.npc === npc && q.step === 0) return QUESTS.welcome.intro;
    if (id === "welcome" && step.kind === "talk" && step.npc === npc) return ["Bravo ! Les pétales servent aux mochis de Yuki et aux bouquets de Hana.", "Tenez, une ramune pour la route. Et passez à ma boutique quand vous voulez."];
    if (step.kind === "give" && step.npc === npc) return [(p.inventory[step.item] ?? 0) >= step.count ? "Oh, c'est pour moi ? Merci infiniment !" : "Vous avez ce que je vous ai demandé ?"];
    if (step.kind === "bring" && step.npc === npc) return [p.catFollows ? "Mochi ! Te voilà enfin, petit chenapan. Merci, merci !" : "Mochi est toujours introuvable… Il aime la vieille ville."];
  }
  const def = NPCS[npc];
  return [def.chatter[Math.abs(salt) % def.chatter.length]!];
}
