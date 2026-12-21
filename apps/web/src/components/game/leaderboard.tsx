"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { GameSlug, LeaderboardEntry } from "@nexus/shared-types";
import { API_BASE } from "@/lib/api";

type Load = { status: "loading" } | { status: "error" } | { status: "ready"; entries: LeaderboardEntry[] };

const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric" });

/** Chargé côté client : la page reste statique et le classement n'est jamais servi périmé après une partie. */
export function Leaderboard({ game, track, label, unit }: { game: GameSlug; track: string; label: string; unit: string }) {
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const headingId = `leaderboard-${track}`;

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${API_BASE}/leaderboards/${game}/${track}?limit=10`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const { entries } = (await res.json()) as { entries: LeaderboardEntry[] };
        setLoad({ status: "ready", entries });
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoad({ status: "error" });
      });
    return () => controller.abort();
  }, [game, track, attempt]);

  return (
    <section aria-labelledby={headingId} aria-busy={load.status === "loading"} className="rounded-3xl border border-line bg-coal p-6 sm:p-8">
      <h3 id={headingId} className="font-display text-3xl">
        Classement · {label}
      </h3>
      <p className="mt-2 text-sm text-silver">Meilleure partie de chaque joueur, rejouée et validée par le serveur.</p>

      {load.status === "loading" && (
        <div className="mt-6 space-y-3" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-5 animate-pulse rounded bg-slate" />
          ))}
        </div>
      )}

      {load.status === "error" && (
        <div className="mt-6 flex flex-wrap items-center gap-3 text-sm text-silver">
          <p>Le classement est momentanément indisponible.</p>
          <button
            type="button"
            onClick={() => {
              setLoad({ status: "loading" });
              setAttempt((a) => a + 1);
            }}
            className="rounded-full border border-line px-4 py-1.5 text-ivory hover:border-silver"
          >
            Réessayer
          </button>
        </div>
      )}

      {load.status === "ready" && load.entries.length === 0 && (
        <p className="mt-6 text-sm text-silver">
          Aucune partie classée pour l&apos;instant.{" "}
          <Link href={`/register?next=/games/${game}/play`} className="text-ivory underline underline-offset-4 hover:text-cyan">
            Créez un compte
          </Link>{" "}
          et prenez la première place.
        </p>
      )}

      {load.status === "ready" && load.entries.length > 0 && (
        <table className="mt-6 w-full text-sm">
          <caption className="sr-only">
            Top {load.entries.length} du parcours {label}, en {unit}
          </caption>
          <thead>
            <tr className="text-left text-silver">
              <th scope="col" className="py-2 pr-3 font-normal">Rang</th>
              <th scope="col" className="py-2 pr-3 font-normal">Joueur</th>
              <th scope="col" className="py-2 pr-3 text-right font-normal">Score</th>
              <th scope="col" className="hidden py-2 text-right font-normal sm:table-cell">Date</th>
            </tr>
          </thead>
          <tbody>
            {load.entries.map((e) => (
              <tr key={`${e.rank}-${e.displayName}`} className="border-t border-line">
                <td className="py-2.5 pr-3 tabular-nums text-silver">{e.rank}</td>
                <th scope="row" className="py-2.5 pr-3 text-left font-medium">{e.displayName}</th>
                <td className="py-2.5 pr-3 text-right tabular-nums">
                  {e.score} <span className="text-silver">{unit}</span>
                </td>
                <td className="hidden py-2.5 text-right text-silver sm:table-cell">
                  <time dateTime={e.achievedAt}>{dateFormat.format(new Date(e.achievedAt))}</time>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
