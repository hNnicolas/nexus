"use client";

import { useDeferredValue, useId, useMemo, useState } from "react";
import type { GameGenre, GameManifest } from "@nexus/shared-types";
import { GENRE_LABELS } from "@/content/games";
import { GameCard } from "./game-card";

type Filter = GameGenre | "all";

function normalize(s: string) {
  return s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

export function GameCatalog({ games }: { games: readonly GameManifest[] }) {
  const [query, setQuery] = useState("");
  const [genre, setGenre] = useState<Filter>("all");
  const [playableOnly, setPlayableOnly] = useState(false);
  const deferred = useDeferredValue(query);
  const searchId = useId();

  const genres = useMemo(() => [...new Set(games.map((g) => g.genre))], [games]);
  const results = useMemo(() => {
    const q = normalize(deferred.trim());
    return games.filter(
      (g) =>
        (genre === "all" || g.genre === genre) &&
        (!playableOnly || g.availability === "playable") &&
        (!q || normalize(`${g.title} ${g.tagline} ${GENRE_LABELS[g.genre]}`).includes(q)),
    );
  }, [games, deferred, genre, playableOnly]);

  const chip = (active: boolean) =>
    `rounded-full border px-4 py-2 text-sm transition ${active ? "border-ivory bg-ivory text-void" : "border-line text-silver hover:border-silver hover:text-ivory"}`;

  return (
    <>
      <search className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-sm">
          <label htmlFor={searchId} className="sr-only">Rechercher un jeu</label>
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher un jeu…"
            className="w-full rounded-full border border-line bg-coal px-5 py-3 text-sm placeholder:text-silver/80 focus:border-cyan focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtrer par genre">
          <button type="button" aria-pressed={genre === "all"} className={chip(genre === "all")} onClick={() => setGenre("all")}>
            Tous
          </button>
          {genres.map((g) => (
            <button key={g} type="button" aria-pressed={genre === g} className={chip(genre === g)} onClick={() => setGenre(g)}>
              {GENRE_LABELS[g]}
            </button>
          ))}
          <label className="ml-1 inline-flex cursor-pointer items-center gap-2 text-sm text-silver">
            <input type="checkbox" checked={playableOnly} onChange={(e) => setPlayableOnly(e.target.checked)} className="size-4 accent-cyan" />
            Jouables uniquement
          </label>
        </div>
      </search>

      <p className="mt-8 text-sm text-silver" role="status" aria-live="polite">
        {results.length} jeu{results.length > 1 ? "x" : ""}
      </p>

      {results.length > 0 ? (
        <ul className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {results.map((g) => (
            <li key={g.slug}>
              <GameCard game={g} headingLevel={2} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-4 rounded-3xl border border-dashed border-line p-10 text-center">
          <p className="font-display text-2xl">Aucun jeu ne correspond.</p>
          <button
            type="button"
            className="btn-ghost mt-5"
            onClick={() => {
              setQuery("");
              setGenre("all");
              setPlayableOnly(false);
            }}
          >
            Réinitialiser les filtres
          </button>
        </div>
      )}
    </>
  );
}
