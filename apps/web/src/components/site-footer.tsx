import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="border-t border-line/60">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-5 py-12 text-sm text-silver sm:flex-row sm:items-end sm:justify-between sm:px-8">
        <div>
          <p className="font-display text-2xl tracking-[0.18em] text-ivory">NEXUS</p>
          <p className="mt-2">One Platform. Infinite Ways to Play.</p>
        </div>
        <nav aria-label="Pied de page">
          <ul className="flex gap-6">
            <li><Link href="/games" className="hover:text-ivory">Catalogue</Link></li>
            <li><Link href="/games/mini-golf-world" className="hover:text-ivory">Mini Golf World</Link></li>
            <li><Link href="/privacy" className="hover:text-ivory">Confidentialité</Link></li>
            <li><Link href="/credits" className="hover:text-ivory">Crédits</Link></li>
          </ul>
        </nav>
        <p>
          Modèles et textures 3D :{" "}
          <a href="https://polyhaven.com" className="underline underline-offset-4 hover:text-ivory" rel="noopener">
            Poly Haven
          </a>
          ,{" "}
          <a href="https://kenney.nl" className="underline underline-offset-4 hover:text-ivory" rel="noopener">
            Kenney
          </a>{" "}
          et{" "}
          <a href="https://kaylousberg.com" className="underline underline-offset-4 hover:text-ivory" rel="noopener">
            KayKit
          </a>{" "}
          (CC0).
        </p>
      </div>
    </footer>
  );
}
