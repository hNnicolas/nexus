import Image from "next/image";
import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { GameCard } from "@/components/game/game-card";
import { COVERS, GAMES, getGame } from "@/content/games";

const ROADMAP: readonly { title: string; text: string; href?: string }[] = [
  { title: "Hub 3D", text: "Une cité flottante à explorer, avec un portail vers chaque univers.", href: "/hub" },
  { title: "Compte NEXUS", text: "Un profil, une progression et des records communs à tous les jeux.", href: "/account" },
  { title: "Multijoueur", text: "Mini Golf se joue déjà en ligne, avec des salles à code ; les autres univers suivront.", href: "/games/mini-golf-world/en-ligne" },
  { title: "Premium", text: "Un abonnement 100 % cosmétique, sans avantage en jeu." },
];

export default function HomePage() {
  const featured = getGame("mini-golf-world")!;
  const cover = COVERS[featured.slug];
  const upcoming = GAMES.filter((g) => g.availability !== "playable");

  return (
    <>
      <SiteHeader />
      <main id="contenu">
        <section aria-labelledby="hero-title" className="relative isolate flex min-h-[92dvh] items-end overflow-hidden">
          {cover && (
            <Image src={cover.src} alt="" fill priority sizes="100vw" className="-z-20 object-cover object-center opacity-70" />
          )}
          <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-void via-void/70 to-void/30" />
          <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_20%_80%,rgba(154,117,255,0.25),transparent_55%)]" />
          <div className="mx-auto w-full max-w-7xl px-5 pt-32 pb-20 sm:px-8 sm:pb-28">
            <p className="eyebrow">Studio NEXUS · Jeux 3D dans le navigateur</p>
            <h1 id="hero-title" className="font-display mt-5 text-[clamp(4rem,14vw,11rem)] leading-[0.85] tracking-[0.04em]">
              NEXUS
            </h1>
            <p className="font-display mt-5 max-w-xl text-2xl text-ivory/90 italic sm:text-3xl">One Platform. Infinite Ways to Play.</p>
            <p className="mt-5 max-w-lg text-silver">
              Plusieurs univers, un seul studio. Deux sont ouverts : <strong className="font-medium text-ivory">{featured.title}</strong>, quatre
              parcours de mini-golf en 3D, seul ou en ligne, et{" "}
              <Link href="/games/kart-universe" className="font-medium text-ivory underline underline-offset-4">
                Kart Universe
              </Link>
              , une course arcade contre quatre pilotes.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Link href={`/games/${featured.slug}/play`} className="btn-primary">
                Jouer à {featured.title}
              </Link>
              <Link href="/hub" className="btn-ghost">
                Explorer la cité
              </Link>
            </div>
          </div>
        </section>

        <section aria-labelledby="featured-title" className="mx-auto max-w-7xl px-5 py-24 sm:px-8">
          <div className="grid items-center gap-12 lg:grid-cols-[1.2fr_1fr]">
            <div className="relative aspect-video overflow-hidden rounded-3xl border border-line">
              {cover && <Image src={cover.src} alt={cover.alt} fill sizes="(min-width: 1024px) 55vw, 100vw" className="object-cover" />}
            </div>
            <div>
              <p className="eyebrow">À la une · Jouable maintenant</p>
              <h2 id="featured-title" className="font-display mt-4 text-5xl">{featured.title}</h2>
              <p className="mt-5 text-silver">{featured.description}</p>
              <ul className="mt-6 flex flex-wrap gap-2">
                {featured.features.map((f) => (
                  <li key={f} className="rounded-full border border-line px-3 py-1 text-xs text-silver">{f}</li>
                ))}
              </ul>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href={`/games/${featured.slug}/play`} className="btn-primary">Lancer la partie</Link>
                <Link href={`/games/${featured.slug}`} className="btn-ghost">Fiche du jeu</Link>
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="universes-title" className="mx-auto max-w-7xl px-5 pb-24 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="eyebrow">Les univers</p>
              <h2 id="universes-title" className="font-display mt-4 text-5xl">En préparation au studio</h2>
            </div>
            <Link href="/games" className="text-sm text-silver underline underline-offset-4 hover:text-ivory">Tout le catalogue</Link>
          </div>
          <ul className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {upcoming.map((g) => (
              <li key={g.slug}><GameCard game={g} /></li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="roadmap-title" className="border-t border-line/60 bg-coal/60">
          <div className="mx-auto max-w-7xl px-5 py-24 sm:px-8">
            <p className="eyebrow">Feuille de route</p>
            <h2 id="roadmap-title" className="font-display mt-4 max-w-2xl text-5xl">Une plateforme qui se construit jeu après jeu</h2>
            <ol className="mt-12 grid gap-px overflow-hidden rounded-3xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
              {ROADMAP.map((item, i) => (
                <li key={item.title} className="bg-coal p-7">
                  <p className="font-display text-4xl text-bronze" aria-hidden="true">{String(i + 1).padStart(2, "0")}</p>
                  <h3 className="mt-4 text-lg font-medium">{item.title}</h3>
                  <p className="mt-2 text-sm text-silver">{item.text}</p>
                  {item.href ? (
                    <Link href={item.href} className="mt-4 inline-block text-xs tracking-wide text-cyan uppercase underline underline-offset-4">
                      Disponible<span className="sr-only"> : {item.title}</span>
                    </Link>
                  ) : (
                    <p className="mt-4 text-xs tracking-wide text-silver uppercase">À venir</p>
                  )}
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
