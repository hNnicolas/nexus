import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AvailabilityBadge } from "@/components/game/availability-badge";
import { GameArt } from "@/components/game/game-art";
import { Leaderboard } from "@/components/game/leaderboard";
import { LocalMatchForm } from "@/components/game/local-match-form";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { CONTROL_LABELS, COVERS, GAMES, GENRE_LABELS, MODE_LABELS, PLAY_TRACKS, RANKED_TRACKS, getGame } from "@/content/games";

export function generateStaticParams() {
  return GAMES.map((g) => ({ slug: g.slug }));
}

export const dynamicParams = false;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const game = getGame((await params).slug);
  if (!game) return {};
  const cover = COVERS[game.slug];
  return {
    title: game.title,
    description: game.tagline,
    openGraph: { title: game.title, description: game.tagline, ...(cover ? { images: [cover.src] } : {}) },
  };
}

export default async function GamePage({ params }: { params: Promise<{ slug: string }> }) {
  const game = getGame((await params).slug);
  if (!game) notFound();
  const playable = game.availability === "playable";
  const players = game.players.min === game.players.max ? `${game.players.min}` : `${game.players.min} à ${game.players.max}`;

  return (
    <>
      <SiteHeader />
      <main id="contenu">
        <section aria-labelledby="game-title" className="relative isolate flex min-h-[70dvh] items-end overflow-hidden">
          <div className="absolute inset-0 -z-20">
            <GameArt game={game} priority sizes="100vw" />
          </div>
          <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-void via-void/75 to-void/20" />
          <div className="mx-auto w-full max-w-7xl px-5 pt-32 pb-14 sm:px-8">
            <nav aria-label="Fil d'Ariane" className="text-sm text-silver">
              <ol className="flex gap-2">
                <li><Link href="/games" className="hover:text-ivory">Jeux</Link></li>
                <li aria-hidden="true">/</li>
                <li aria-current="page" className="text-ivory">{game.title}</li>
              </ol>
            </nav>
            <div className="mt-6"><AvailabilityBadge availability={game.availability} /></div>
            <h1 id="game-title" className="font-display mt-4 text-[clamp(3rem,9vw,7rem)] leading-none">{game.title}</h1>
            <p className="mt-4 max-w-xl text-lg text-ivory/90">{game.tagline}</p>
            <div className="mt-8">
              {playable ? (
                <Link href={`/games/${game.slug}/play`} className="btn-primary">Jouer maintenant</Link>
              ) : (
                <p className="max-w-md rounded-2xl border border-line bg-void/70 px-5 py-4 text-sm text-silver backdrop-blur">
                  Ce jeu est en cours de développement au studio. Il n&apos;est pas encore jouable.
                </p>
              )}
            </div>
          </div>
        </section>

        <section aria-labelledby="about-title" className="mx-auto grid max-w-7xl gap-14 px-5 py-20 sm:px-8 lg:grid-cols-[1.5fr_1fr]">
          <div>
            <h2 id="about-title" className="font-display text-4xl">À propos</h2>
            <p className="mt-5 leading-relaxed text-silver">{game.description}</p>
            <h3 className="mt-10 text-lg font-medium">Points forts</h3>
            <ul className="mt-4 flex flex-wrap gap-2">
              {game.features.map((f) => (
                <li key={f} className="rounded-full border border-line px-3 py-1 text-sm text-silver">{f}</li>
              ))}
            </ul>
          </div>
          <dl className="grid h-fit grid-cols-2 gap-px overflow-hidden rounded-3xl border border-line bg-line text-sm">
            {[
              ["Genre", GENRE_LABELS[game.genre]],
              ["Joueurs", players],
              ["Modes", game.modes.map((m) => MODE_LABELS[m]).join(", ")],
              ["Commandes", game.controls.map((c) => CONTROL_LABELS[c]).join(", ")],
            ].map(([term, value]) => (
              <div key={term} className="bg-coal p-5">
                <dt className="text-silver">{term}</dt>
                <dd className="mt-1 text-ivory">{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        {PLAY_TRACKS[game.slug] && (
          <section aria-labelledby="tracks-title" className="mx-auto max-w-7xl px-5 pb-16 sm:px-8">
            <h2 id="tracks-title" className="font-display text-4xl">
              {game.slug === "kart-universe" ? "Circuits" : "Parcours"}
            </h2>
            <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {PLAY_TRACKS[game.slug]!.map((t) => (
                <li key={t.id} className="flex flex-col justify-between gap-4 rounded-2xl border border-line bg-coal p-6">
                  <div>
                    <h3 className="text-lg font-medium">{t.name}</h3>
                    <p className="mt-1 text-sm text-silver">{t.summary}</p>
                  </div>
                  <Link href={t.href} className="btn-ghost self-start">
                    Jouer<span className="sr-only"> : {t.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {game.slug === "lantern-duel" && (
          <section id="a-plusieurs" aria-labelledby="duel-online-title" className="mx-auto max-w-7xl px-5 pb-16 sm:px-8">
            <h2 id="duel-online-title" className="font-display text-4xl">Duel en ligne</h2>
            <p className="mt-3 max-w-2xl text-silver">Affrontez un ami chacun sur son appareil : créez une salle, partagez le code, choisissez vos combattants.</p>
            <Link href="/games/lantern-duel/en-ligne" className="btn-primary mt-6 inline-flex">
              Jouer en ligne
            </Link>
          </section>
        )}

        {game.slug === "mini-golf-world" && (
          <section id="a-plusieurs" aria-labelledby="local-title" className="mx-auto max-w-7xl px-5 pb-16 sm:px-8">
            <h2 id="local-title" className="font-display text-4xl">Jouer à plusieurs</h2>
            <p className="mt-3 max-w-2xl text-silver">
              De 2 à 4 joueurs sur le même écran, chacun son tour : chaque joueur termine le trou avant de passer la main. Ces parties ne comptent pas pour le classement.
            </p>
            <LocalMatchForm />
            <p className="mt-6 text-silver">
              Chacun sur son appareil ?{" "}
              <Link href="/games/mini-golf-world/en-ligne" className="text-ivory underline underline-offset-4">
                Jouer en ligne
              </Link>
            </p>
            <p className="mt-2 text-silver">
              Une télé et des téléphones ?{" "}
              <Link href="/games/mini-golf-world/salon" className="text-ivory underline underline-offset-4">
                Mode salon
              </Link>{" "}
              : la partie s&apos;affiche sur le grand écran, chaque joueur vise avec son téléphone.
            </p>
          </section>
        )}

        {RANKED_TRACKS[game.slug] && (
          <section aria-labelledby="ranking-title" className="mx-auto max-w-7xl px-5 pb-20 sm:px-8">
            <h2 id="ranking-title" className="sr-only">Classements</h2>
            <div className="grid gap-6 lg:grid-cols-2">
              {RANKED_TRACKS[game.slug]!.map((t) => (
                <Leaderboard key={t.track} game={game.slug} track={t.track} label={t.label} unit={t.unit} />
              ))}
            </div>
          </section>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
