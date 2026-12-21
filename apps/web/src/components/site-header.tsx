"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AccountMenu } from "./auth/account-menu";

const NAV = [
  { href: "/", label: "Accueil" },
  { href: "/hub", label: "Hub" },
  { href: "/games", label: "Jeux" },
] as const;

export function SiteHeader() {
  const pathname = usePathname();
  return (
    <header className="absolute inset-x-0 top-0 z-30">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8">
        <Link href="/" className="font-display text-2xl tracking-[0.18em]" aria-label="NEXUS, accueil">
          NEXUS
        </Link>
        <div className="flex items-center gap-2 sm:gap-4">
        <nav aria-label="Navigation principale">
          <ul className="flex items-center gap-1 text-sm">
            {NAV.map((item) => {
              const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`rounded-full px-2.5 py-2 transition hover:text-ivory sm:px-4 ${active ? "text-ivory" : "text-silver"}`}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <AccountMenu />
        </div>
      </div>
    </header>
  );
}
