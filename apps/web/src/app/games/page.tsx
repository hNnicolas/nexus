import type { Metadata } from "next";
import { GameCatalog } from "@/components/game/game-catalog";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { GAMES } from "@/content/games";

export const metadata: Metadata = {
  title: "Catalogue des jeux",
  description: "Tous les jeux NEXUS : ceux qui sont jouables dans le navigateur et ceux qui sont en développement au studio.",
};

export default function GamesPage() {
  return (
    <>
      <SiteHeader />
      <main id="contenu" className="mx-auto max-w-7xl px-5 pt-36 pb-24 sm:px-8">
        <p className="eyebrow">Catalogue</p>
        <h1 className="font-display mt-4 text-6xl">Les jeux NEXUS</h1>
        <p className="mt-4 max-w-xl text-silver">Chaque univers a sa propre identité, mais votre progression reste la même d&apos;un jeu à l&apos;autre.</p>
        <div className="mt-12">
          <GameCatalog games={GAMES} />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
