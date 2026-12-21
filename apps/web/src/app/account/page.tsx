import type { Metadata } from "next";
import { AccountView } from "@/components/auth/account-view";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

export const metadata: Metadata = { title: "Mon compte", robots: { index: false } };

export default function AccountPage() {
  return (
    <>
      <SiteHeader />
      <main id="contenu" className="mx-auto min-h-dvh max-w-3xl px-5 pt-32 pb-20 sm:px-8">
        <p className="eyebrow">Compte NEXUS</p>
        <h1 className="font-display mt-3 text-5xl">Mon compte</h1>
        <AccountView />
      </main>
      <SiteFooter />
    </>
  );
}
