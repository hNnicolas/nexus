import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

export const metadata: Metadata = {
  title: "Confidentialité",
  description: "Les données que NEXUS conserve, pourquoi, combien de temps, et comment les exporter ou les supprimer.",
};

const ROWS = [
  ["Adresse e-mail", "Vous connecter", "Jusqu'à la suppression du compte"],
  ["Pseudo", "Vous identifier au classement (public)", "Jusqu'à la suppression du compte"],
  ["Mot de passe", "Vous authentifier ; seul un haché Argon2id est stocké", "Jusqu'à la suppression du compte"],
  ["Sessions", "Vous garder connecté ; seul un haché du jeton est stocké", "30 jours, ou jusqu'à la déconnexion"],
  ["Parties classées (score, dates, tirs joués)", "Valider le score en rejouant la partie, établir le classement, détecter la triche", "Jusqu'à la suppression du compte"],
  ["Parties commencées puis abandonnées", "Aucun usage", "Supprimées après 24 heures"],
  ["Empreinte chiffrée de l'adresse IP", "Limiter les tentatives (connexion, inscription, parties)", "Une minute d'usage, effacée sous 24 heures"],
] as const;

export default function PrivacyPage() {
  return (
    <>
      <SiteHeader />
      <main id="contenu" className="mx-auto min-h-dvh max-w-3xl px-5 pt-32 pb-20 sm:px-8">
        <p className="eyebrow">Données personnelles</p>
        <h1 className="font-display mt-3 text-5xl">Confidentialité</h1>
        <p className="mt-5 leading-relaxed text-silver">
          NEXUS ne collecte que ce qu&apos;il faut pour faire fonctionner votre compte et un classement honnête. Aucune publicité, aucun
          traceur tiers, aucune revente.
        </p>

        <section aria-labelledby="guest" className="mt-12">
          <h2 id="guest" className="font-display text-3xl">Sans compte</h2>
          <p className="mt-4 leading-relaxed text-silver">
            En mode invité, votre progression et vos records restent dans votre navigateur (stockage local) : rien n&apos;est envoyé au
            serveur. Les polices et les modèles 3D sont servis par NEXUS lui-même, sans appel à un service tiers.
          </p>
        </section>

        <section aria-labelledby="account" className="mt-12">
          <h2 id="account" className="font-display text-3xl">Avec un compte</h2>
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[34rem] text-sm">
              <caption className="sr-only">Données conservées, finalité et durée</caption>
              <thead>
                <tr className="text-left text-silver">
                  <th scope="col" className="py-2 pr-4 font-normal">Donnée</th>
                  <th scope="col" className="py-2 pr-4 font-normal">Pourquoi</th>
                  <th scope="col" className="py-2 font-normal">Durée</th>
                </tr>
              </thead>
              <tbody>
                {ROWS.map(([data, why, how]) => (
                  <tr key={data} className="border-t border-line align-top">
                    <th scope="row" className="py-3 pr-4 text-left font-medium">{data}</th>
                    <td className="py-3 pr-4 text-silver">{why}</td>
                    <td className="py-3 text-silver">{how}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-5 leading-relaxed text-silver">
            Ces traitements sont nécessaires au service que vous demandez en créant un compte. Votre adresse IP sert uniquement à limiter
            les tentatives de connexion : elle n&apos;est jamais enregistrée en clair ni journalisée. Seule une empreinte chiffrée
            (HMAC), impossible à relier à votre IP sans la clé du serveur, est conservée le temps du compteur, puis effacée sous 24 heures.
          </p>
        </section>

        <section aria-labelledby="cookies" className="mt-12">
          <h2 id="cookies" className="font-display text-3xl">Cookies</h2>
          <p className="mt-4 leading-relaxed text-silver">
            Un seul cookie, <code className="text-ivory">nexus_session</code>, posé à la connexion et indispensable pour rester connecté.
            Il n&apos;est pas lisible par les scripts de la page et n&apos;est jamais envoyé à un autre site. Aucun cookie de mesure
            d&apos;audience ou de publicité.
          </p>
        </section>

        <section aria-labelledby="rights" className="mt-12">
          <h2 id="rights" className="font-display text-3xl">Vos droits</h2>
          <ul className="mt-4 list-disc space-y-2 pl-5 leading-relaxed text-silver">
            <li>
              <strong className="text-ivory">Accès et portabilité</strong> : téléchargez toutes vos données au format JSON depuis{" "}
              <Link href="/account" className="text-ivory underline underline-offset-4 hover:text-cyan">Mon compte</Link>.
            </li>
            <li>
              <strong className="text-ivory">Effacement</strong> : la suppression du compte, depuis la même page, efface immédiatement
              votre profil, vos sessions, vos parties et vos places au classement.
            </li>
            <li>
              Vous pouvez aussi adresser une réclamation à la{" "}
              <a href="https://www.cnil.fr/fr/plaintes" className="text-ivory underline underline-offset-4 hover:text-cyan" rel="noopener">
                CNIL
              </a>
              .
            </li>
          </ul>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
