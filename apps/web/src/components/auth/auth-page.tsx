import { Suspense } from "react";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { AuthForm } from "./auth-form";

export function AuthPage({ mode, title, intro }: { mode: "login" | "register"; title: string; intro: string }) {
  return (
    <>
      <SiteHeader />
      <main id="contenu" className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 pt-28 pb-16">
        <p className="eyebrow">Compte NEXUS</p>
        <h1 className="font-display mt-3 text-5xl">{title}</h1>
        <p className="mt-3 text-silver">{intro}</p>
        <Suspense>
          <AuthForm mode={mode} />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}
