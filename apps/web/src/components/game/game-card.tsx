import Link from "next/link";
import type { GameManifest } from "@nexus/shared-types";
import { GENRE_LABELS } from "@/content/games";
import { AvailabilityBadge } from "./availability-badge";
import { GameArt } from "./game-art";

export function GameCard({
  game,
  headingLevel = 3,
}: {
  game: GameManifest;
  headingLevel?: 2 | 3;
}) {
  const Heading = `h${headingLevel}` as const;
  return (
    <article className="group relative flex aspect-4/5 flex-col justify-end overflow-hidden rounded-3xl border border-line/70 bg-coal">
      <div className="absolute inset-0 transition duration-700 ease-cinematic group-hover:scale-[1.04]">
        <GameArt
          game={game}
          sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
        />
      </div>
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-linear-to-t from-void via-void/60 to-transparent"
      />
      <div className="absolute top-4 left-4">
        <AvailabilityBadge availability={game.availability} />
      </div>
      <div className="relative p-6">
        <p className="eyebrow">{GENRE_LABELS[game.genre]}</p>
        <Heading className="font-display mt-2 text-3xl">
          <Link
            href={`/games/${game.slug}`}
            className="after:absolute after:inset-0 focus-visible:outline-none"
          >
            {game.title}
          </Link>
        </Heading>
        <p className="mt-2 text-sm text-silver">{game.tagline}</p>
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-3xl ring-cyan transition group-focus-within:ring-2"
      />
    </article>
  );
}
