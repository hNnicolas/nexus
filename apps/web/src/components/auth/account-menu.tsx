"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "./auth-provider";
import { LogoutButton } from "./logout-button";

export function AccountMenu() {
  const { state } = useAuth();
  const pathname = usePathname();

  // Largeur réservée pendant le chargement : l'en-tête ne saute pas quand l'état arrive.
  if (state.status === "loading") return <div aria-hidden="true" className="h-9 w-28" />;

  if (state.status !== "authenticated") {
    const next = pathname === "/login" || pathname === "/register" ? "" : `?next=${encodeURIComponent(pathname)}`;
    return (
      <Link href={`/login${next}`} className="rounded-full border border-line px-3 py-2 text-sm text-ivory transition hover:border-silver sm:px-4">
        Se connecter
      </Link>
    );
  }

  const { profile } = state;
  // Sur mobile, la déconnexion se fait depuis la page du compte.
  return (
    <div className="flex items-center gap-3 text-sm">
      <Link
        href="/account"
        aria-current={pathname === "/account" ? "page" : undefined}
        className="rounded-full border border-line px-3 py-2 text-silver transition hover:text-ivory sm:border-transparent sm:px-2"
      >
        <span className="sr-only">Mon compte : </span>
        <span className="inline-block max-w-20 truncate align-bottom text-ivory sm:max-w-none">{profile.displayName}</span>
        <span className="hidden sm:inline"> · niveau {profile.level}</span>
      </Link>
      <div className="hidden sm:contents">
        <LogoutButton />
      </div>
    </div>
  );
}
