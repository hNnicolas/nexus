import Image from "next/image";
import type { GameManifest } from "@nexus/shared-types";
import { COVERS } from "@/content/games";

/** Visuel de jeu : capture réelle si elle existe, sinon composition aux couleurs de l'univers (décorative). */
export function GameArt({ game, priority = false, sizes }: { game: GameManifest; priority?: boolean; sizes: string }) {
  const cover = COVERS[game.slug];
  const { from, via, to } = game.palette;
  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: `linear-gradient(135deg, ${from}, ${via} 55%, ${to})` }}>
      {cover ? (
        <Image src={cover.src} alt={cover.alt} fill priority={priority} sizes={sizes} className="object-cover" />
      ) : (
        <div aria-hidden="true" className="absolute inset-0">
          <div className="grain absolute inset-0 opacity-25 mix-blend-overlay" />
          <span className="font-display absolute -right-4 -bottom-10 text-[11rem] leading-none text-white/10 select-none">
            {game.title.split(" ")[0]}
          </span>
        </div>
      )}
    </div>
  );
}
