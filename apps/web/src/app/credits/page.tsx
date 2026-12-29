import type { Metadata } from "next";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import credits from "@/content/asset-credits.json";
import { getGame } from "@/content/games";

export const metadata: Metadata = {
  title: "Crédits",
  description: "Les modèles 3D, textures et ciels utilisés par les jeux NEXUS, leurs auteurs et leurs licences.",
};

const LICENSE_URL: Record<string, string> = {
  "CC0 1.0": "https://creativecommons.org/publicdomain/zero/1.0/deed.fr",
  "CC BY 3.0": "https://creativecommons.org/licenses/by/3.0/deed.fr",
  "CC BY 4.0": "https://creativecommons.org/licenses/by/4.0/deed.fr",
};

export default function CreditsPage() {
  const games = [...new Set(credits.map((c) => c.game))];
  return (
    <>
      <SiteHeader />
      <main id="contenu" className="mx-auto min-h-dvh max-w-4xl px-5 pt-32 pb-20 sm:px-8">
        <p className="eyebrow">Assets</p>
        <h1 className="font-display mt-3 text-5xl">Crédits</h1>
        <p className="mt-5 leading-relaxed text-silver">
          Les décors, véhicules et textures des jeux viennent de créateurs qui les partagent sous licence libre. Merci à eux. Seules les
          licences CC0 (domaine public) et CC BY (attribution) sont utilisées : les modèles sous licence non commerciale sont refusés.
        </p>

        {games.map((game) => (
          <section key={game} aria-labelledby={`credits-${game}`} className="mt-12">
            <h2 id={`credits-${game}`} className="font-display text-3xl">
              {getGame(game)?.title ?? (game === "hub" ? "La cité flottante (hub)" : game)}
            </h2>
            <ul className="mt-5 divide-y divide-slate/60 border-y border-slate/60">
              {credits
                .filter((c) => c.game === game)
                .map((c) => (
                  <li key={c.url || c.name} className="grid gap-1 py-4 sm:grid-cols-[1fr_auto] sm:gap-6">
                    <div>
                      <p>
                        {c.url ? (
                          <a href={c.url} rel="noopener" className="underline underline-offset-4 hover:text-cyan">
                            {c.name}
                          </a>
                        ) : (
                          c.name
                        )}
                        {c.authors.length > 0 && <span className="text-silver"> par {c.authors.join(", ")}</span>}
                      </p>
                      <p className="mt-1 text-sm text-silver">
                        {c.use} · {c.source}
                      </p>
                    </div>
                    <p className="text-sm sm:text-right">
                      {LICENSE_URL[c.license] ? (
                        <a href={LICENSE_URL[c.license]} rel="license noopener" className="underline underline-offset-4 hover:text-cyan">
                          {c.license}
                        </a>
                      ) : (
                        c.license
                      )}
                    </p>
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </main>
      <SiteFooter />
    </>
  );
}
