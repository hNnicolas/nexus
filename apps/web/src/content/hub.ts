import type { GameManifest, GameSlug } from "@nexus/shared-types";
import { GAMES } from "./games";

const DISTRICTS: Record<GameSlug, { name: string; blurb: string }> = {
  "mini-golf-world": { name: "Quartier du Lagon", blurb: "Une île de sable au milieu d'un lagon turquoise." },
  "kart-universe": { name: "Quartier des Circuits", blurb: "Des pistes suspendues entre les tours." },
  "kawaii-town": { name: "Quartier Sakura", blurb: "Des ruelles pastel sous les cerisiers en fleurs." },
  "lantern-duel": { name: "Quartier du Dojo", blurb: "Un dojo éclairé aux lanternes où l'on se mesure en duel." },
  "party-rush": { name: "Quartier de l'Arène", blurb: "Des plateformes colorées qui ne tiennent jamais longtemps." },
  "dungeon-zero": { name: "Quartier des Catacombes", blurb: "Des escaliers qui descendent sous la cité." },
  neocity: { name: "Quartier Skyline", blurb: "Un chantier de ville futuriste, bloc après bloc." },
};

export interface HubPortal {
  slug: GameSlug;
  title: string;
  district: string;
  blurb: string;
  playable: boolean;
  href: string;
  palette: GameManifest["palette"];
}

export const HUB_PORTALS: readonly HubPortal[] = GAMES.map((g) => {
  const playable = g.availability === "playable";
  return {
    slug: g.slug,
    title: g.title,
    district: DISTRICTS[g.slug].name,
    blurb: DISTRICTS[g.slug].blurb,
    playable,
    href: playable ? `/games/${g.slug}/play` : `/games/${g.slug}`,
    palette: g.palette,
  };
});
