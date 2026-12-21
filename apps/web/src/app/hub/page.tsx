import type { Metadata } from "next";
import { HubView } from "@/components/hub/hub-view";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

export const metadata: Metadata = {
  title: "Hub · La cité flottante",
  description: "Explorez la cité flottante NEXUS : chaque quartier ouvre un portail vers un univers de jeu, jouable ou en développement.",
  alternates: { canonical: "/hub" },
  openGraph: { title: "Hub NEXUS · La cité flottante", url: "/hub" },
};

export default function HubPage() {
  return (
    <>
      <SiteHeader />
      <main id="contenu">
        <HubView />
      </main>
      <SiteFooter />
    </>
  );
}
