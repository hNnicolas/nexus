import { ITEMS, type ItemId } from "./items";
import type { Progress } from "./progress";

export type NpcId = "momo" | "hana" | "kaito" | "yuki" | "ren";
export type AnimalTarget = "cat" | "fox";
export type PlaceId = "foxDen";
export type QuestId = "welcome" | "cat" | "parcel" | "petals" | "fox" | "matsuri" | "garden" | "fishing";

export type Step =
  | { kind: "talk"; npc: NpcId; text: string }
  | { kind: "collect"; item: ItemId; count: number; text: string }
  | { kind: "give"; item: ItemId; count: number; npc: NpcId; text: string }
  | { kind: "find"; target: AnimalTarget; text: string }
  | { kind: "bring"; npc: NpcId; text: string }
  | { kind: "reach"; place: PlaceId; text: string }
  | { kind: "matsuri"; stars: number; text: string };

export interface QuestDef {
  title: string;
  giver: NpcId;
  description: string;
  /** Ce que dit le donneur de quête en la proposant. */
  intro: string[];
  requires: QuestId[];
  /** Objets remis au départ. */
  start?: Partial<Record<ItemId, number>>;
  steps: Step[];
  reward: { yen: number; items?: Partial<Record<ItemId, number>>; character?: number };
}

export interface QuestState {
  status: "locked" | "available" | "active" | "done";
  step: number;
  count: number;
}

export const QUESTS: Record<QuestId, QuestDef> = {
  welcome: {
    title: "Bienvenue à Sakura Village",
    giver: "momo",
    description: "Momo, la marchande de la place de la gare, vous fait découvrir le village.",
    intro: ["Bienvenue à Sakura Village ! Moi, c'est Momo.", "Les cerisiers perdent leurs pétales partout en ce moment. Ramassez-en cinq, je vous montrerai ce qu'on en fait ici."],
    requires: [],
    steps: [
      { kind: "talk", npc: "momo", text: "Parlez à Momo, sur la place de la gare" },
      { kind: "collect", item: "petal", count: 5, text: "Ramassez 5 pétales de sakura" },
      { kind: "talk", npc: "momo", text: "Revenez voir Momo avec vos pétales" },
    ],
    reward: { yen: 200, items: { ramune: 1 } },
  },
  cat: {
    title: "Le chat perdu",
    giver: "hana",
    description: "Mochi, le chat de Hana la fleuriste, s'est sauvé vers la vieille ville.",
    intro: ["Oh non, Mochi s'est encore sauvé !", "Il adore les ruelles de la vieille ville, à l'ouest. Vous pourriez me le ramener ?"],
    requires: ["welcome"],
    steps: [
      { kind: "find", target: "cat", text: "Retrouvez Mochi, le chat, dans la vieille ville (à l'ouest)" },
      { kind: "bring", npc: "hana", text: "Ramenez Mochi à Hana, devant la fleuriste" },
    ],
    reward: { yen: 400, items: { bell: 1 } },
  },
  parcel: {
    title: "Un colis pour le temple",
    giver: "kaito",
    description: "Kaito, le cuisinier du yatai, a préparé un bento pour Ren, le gardien du sanctuaire.",
    intro: ["Ren, le gardien du sanctuaire, oublie toujours de manger.", "Tenez, apportez-lui ce bento. Le sanctuaire est tout au nord, après le grand torii."],
    requires: ["welcome"],
    start: { bento: 1 },
    steps: [{ kind: "give", item: "bento", count: 1, npc: "ren", text: "Apportez le bento à Ren, au sanctuaire (au nord)" }],
    reward: { yen: 300, items: { dango: 2 } },
  },
  petals: {
    title: "Pétales porte-bonheur",
    giver: "yuki",
    description: "Yuki, du café Kawazuya, prépare des sakura mochis pour la fête.",
    intro: ["Pour mes sakura mochis, il me faut des pétales bien frais.", "Apportez-m'en quinze et je vous en garde deux !"],
    requires: ["welcome"],
    steps: [{ kind: "give", item: "petal", count: 15, npc: "yuki", text: "Apportez 15 pétales à Yuki, au café Kawazuya (au sud-ouest)" }],
    reward: { yen: 150, items: { mochi: 2 } },
  },
  fox: {
    title: "Le secret du renard",
    giver: "ren",
    description: "Un renard roux rôde au sanctuaire. Ren pense qu'il garde un trésor.",
    intro: ["Merci pour le repas ! Dites, avez-vous vu le renard du sanctuaire ?", "On raconte qu'il conduit les gens gentils jusqu'à sa cachette. Cherchez-le près de la pagode."],
    requires: ["parcel"],
    steps: [
      { kind: "find", target: "fox", text: "Trouvez le renard près de la pagode" },
      { kind: "reach", place: "foxDen", text: "Suivez le renard jusqu'à sa cachette" },
      { kind: "collect", item: "omamori", count: 1, text: "Ramassez ce que le renard a caché" },
    ],
    reward: { yen: 600, character: 3 },
  },
  matsuri: {
    title: "Aider le restaurateur",
    giver: "kaito",
    description: "Le soir du matsuri, les stands débordent. Kaito a besoin d'aide pour servir.",
    intro: ["Ce soir c'est le matsuri, et je suis seul derrière le yatai…", "Lancez le défi Matsuri depuis l'écran d'accueil et décrochez au moins une étoile !"],
    requires: ["parcel"],
    steps: [{ kind: "matsuri", stars: 1, text: "Décrochez une étoile au défi Matsuri (écran d'accueil)" }],
    reward: { yen: 800, items: { mochi: 1 } },
  },
  garden: {
    title: "Le potager de Hana",
    giver: "hana",
    description: "Hana prête un coin du jardin de la vieille ville pour y faire pousser des légumes.",
    intro: [
      "Mochi est rentré, alors j'ai enfin le temps de jardiner !",
      "Voici des graines de navet. Le potager est au milieu du jardin de la vieille ville, à l'est : plantez, arrosez, et rapportez-moi trois navets.",
    ],
    requires: ["cat"],
    start: { seedTurnip: 4 },
    steps: [{ kind: "give", item: "turnip", count: 3, npc: "hana", text: "Faites pousser 3 navets au potager et apportez-les à Hana" }],
    reward: { yen: 250, items: { seedCarrot: 3, seedPumpkin: 1 } },
  },
  fishing: {
    title: "Les carpes du sanctuaire",
    giver: "ren",
    description: "Ren veut savoir si les carpes koï de l'étang du sanctuaire se portent bien.",
    intro: [
      "Les carpes de l'étang sont là depuis plus longtemps que moi.",
      "Prenez cette canne : pêchez une carpe koï et montrez-la moi. Je la remettrai à l'eau, promis.",
    ],
    requires: ["parcel"],
    start: { rod: 1 },
    steps: [{ kind: "give", item: "koi", count: 1, npc: "ren", text: "Pêchez une carpe koï dans l'étang et montrez-la à Ren" }],
    reward: { yen: 400, items: { fishTreat: 2 } },
  },
};

export const QUEST_IDS = Object.keys(QUESTS) as QuestId[];

export function initialQuests(): Record<string, QuestState> {
  const q: Record<string, QuestState> = {};
  for (const id of QUEST_IDS) q[id] = { status: QUESTS[id].requires.length ? "locked" : "active", step: 0, count: 0 };
  return q;
}

export type QuestEvent =
  | { type: "talk"; npc: NpcId }
  | { type: "found"; target: AnimalTarget }
  | { type: "reach"; place: PlaceId }
  | { type: "matsuri"; stars: number }
  /** Le sac a changé : les objectifs de collecte sont revérifiés. */
  | { type: "inventory" };

export interface QuestNotice {
  kind: "started" | "step" | "done" | "unlocked" | "missing";
  quest: QuestId;
  text: string;
}

export const currentStep = (p: Progress, id: QuestId): Step | null => {
  const q = p.quests[id];
  return q?.status === "active" ? (QUESTS[id].steps[q.step] ?? null) : null;
};

/** Mission à afficher en objectif : la première active, dans l'ordre du carnet. */
export function activeObjective(p: Progress): { quest: QuestId; title: string; text: string } | null {
  for (const id of QUEST_IDS) {
    const step = currentStep(p, id);
    if (step) return { quest: id, title: QUESTS[id].title, text: stepText(p, step) };
  }
  for (const id of QUEST_IDS) if (p.quests[id]?.status === "available") return { quest: id, title: QUESTS[id].title, text: `Parlez à ${NPC_SHORT[QUESTS[id].giver]} pour commencer` };
  return null;
}

export const NPC_SHORT: Record<NpcId, string> = { momo: "Momo", hana: "Hana", kaito: "Kaito", yuki: "Yuki", ren: "Ren" };

export function stepText(p: Progress, step: Step): string {
  if (step.kind === "collect" || step.kind === "give") return `${step.text} (${Math.min(p.inventory[step.item] ?? 0, step.count)}/${step.count})`;
  return step.text;
}

/**
 * Fait avancer les missions après un événement. Modifie `p` (étapes, sac, yens, personnages) et renvoie les annonces à faire.
 * `catFollows` : Mochi suit le joueur (étape « ramener »).
 */
export function questEvent(p: Progress, e: QuestEvent): QuestNotice[] {
  const notices: QuestNotice[] = [];
  // Parler au donneur d'une mission disponible la lance.
  if (e.type === "talk")
    for (const id of QUEST_IDS) {
      const q = p.quests[id]!;
      if (q.status !== "available" || QUESTS[id].giver !== e.npc) continue;
      q.status = "active";
      q.step = 0;
      for (const [item, n] of Object.entries(QUESTS[id].start ?? {})) p.inventory[item as ItemId] = (p.inventory[item as ItemId] ?? 0) + n;
      notices.push({ kind: "started", quest: id, text: `Nouvelle mission : ${QUESTS[id].title}` });
      break;
    }

  for (const id of QUEST_IDS) {
    const q = p.quests[id]!;
    // Plusieurs étapes peuvent se valider d'un coup (collecte déjà faite, par exemple).
    for (let guard = 0; guard < 8 && q.status === "active"; guard++) {
      const step = QUESTS[id].steps[q.step];
      if (!step || !advances(p, step, e, notices, id)) break;
      q.step++;
      if (q.step >= QUESTS[id].steps.length) complete(p, id, notices);
      else notices.push({ kind: "step", quest: id, text: stepText(p, QUESTS[id].steps[q.step]!) });
      // Un même « parler » ne valide qu'une étape.
      if (step.kind === "talk" || step.kind === "give" || step.kind === "bring") e = { type: "inventory" };
    }
  }
  return notices;
}

function advances(p: Progress, step: Step, e: QuestEvent, notices: QuestNotice[], id: QuestId): boolean {
  switch (step.kind) {
    case "talk":
      return e.type === "talk" && e.npc === step.npc;
    case "collect":
      return (p.inventory[step.item] ?? 0) >= step.count;
    case "give": {
      if (e.type !== "talk" || e.npc !== step.npc) return false;
      const have = p.inventory[step.item] ?? 0;
      if (have < step.count) {
        notices.push({ kind: "missing", quest: id, text: `Il vous manque ${step.count - have} × ${ITEMS[step.item].name.toLowerCase()}.` });
        return false;
      }
      const left = have - step.count;
      if (left > 0) p.inventory[step.item] = left;
      else delete p.inventory[step.item];
      return true;
    }
    case "find":
      return e.type === "found" && e.target === step.target;
    case "bring":
      if (e.type !== "talk" || e.npc !== step.npc) return false;
      if (!p.catFollows) {
        notices.push({ kind: "missing", quest: id, text: "Mochi ne vous suit pas : retournez le chercher." });
        return false;
      }
      p.catFollows = false;
      return true;
    case "reach":
      return e.type === "reach" && e.place === step.place;
    case "matsuri":
      return e.type === "matsuri" && e.stars >= step.stars;
  }
}

function complete(p: Progress, id: QuestId, notices: QuestNotice[]) {
  const q = p.quests[id]!;
  const def = QUESTS[id];
  q.status = "done";
  p.yen += def.reward.yen;
  const gifts = Object.entries(def.reward.items ?? {}).map(([item, n]) => {
    p.inventory[item as ItemId] = (p.inventory[item as ItemId] ?? 0) + n;
    return `${n} × ${ITEMS[item as ItemId].name.toLowerCase()}`;
  });
  if (def.reward.character !== undefined && !p.unlocked.includes(def.reward.character)) {
    p.unlocked.push(def.reward.character);
    gifts.push("un nouveau personnage");
  }
  notices.push({ kind: "done", quest: id, text: `Mission accomplie : ${def.title}. +${def.reward.yen} ¥${gifts.length ? `, ${gifts.join(", ")}` : ""}.` });
  notices.push(...refreshUnlocks(p));
}

/** Rend disponibles les missions verrouillées dont tous les prérequis sont terminés. */
export function refreshUnlocks(p: Progress): QuestNotice[] {
  const notices: QuestNotice[] = [];
  for (const id of QUEST_IDS) {
    const q = p.quests[id]!;
    if (q.status === "locked" && QUESTS[id].requires.every((r) => p.quests[r]?.status === "done")) {
      q.status = "available";
      notices.push({ kind: "unlocked", quest: id, text: `${NPC_SHORT[QUESTS[id].giver]} a quelque chose à vous demander : ${QUESTS[id].title}.` });
    }
  }
  return notices;
}
