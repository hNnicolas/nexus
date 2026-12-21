"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useAuth } from "./auth-provider";

export function AccountMenu() {
  const { state, logout } = useAuth();
  const pathname = usePathname();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  // Largeur réservée pendant le chargement : l'en-tête ne saute pas quand l'état arrive.
  if (state.status === "loading") return <div aria-hidden="true" className="h-9 w-28" />;

  if (state.status !== "authenticated") {
    const next = pathname === "/login" || pathname === "/register" ? "" : `?next=${encodeURIComponent(pathname)}`;
    return (
      <Link href={`/login${next}`} className="rounded-full border border-line px-4 py-2 text-sm text-ivory transition hover:border-silver">
        Se connecter
      </Link>
    );
  }

  const { profile } = state;
  return (
    <div className="flex items-center gap-3 text-sm">
      <p className="hidden text-silver sm:block">
        <span className="text-ivory">{profile.displayName}</span> · niveau {profile.level}
      </p>
      <button
        type="button"
        disabled={pending}
        onClick={async () => {
          setPending(true);
          setFailed(!(await logout()));
          setPending(false);
        }}
        className="rounded-full border border-line px-4 py-2 text-ivory transition hover:border-silver disabled:opacity-60"
      >
        {pending ? "Déconnexion…" : "Se déconnecter"}
      </button>
      <p role="status" className="sr-only">
        {failed ? "La déconnexion a échoué, réessayez." : ""}
      </p>
    </div>
  );
}
