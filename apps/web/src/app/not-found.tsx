import Link from "next/link";

export default function NotFound() {
  return (
    <main id="contenu" className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <p className="eyebrow">Erreur 404</p>
      <h1 className="font-display mt-4 text-6xl">Cette page n&apos;existe pas.</h1>
      <Link href="/" className="btn-primary mt-8">Retour à l&apos;accueil</Link>
    </main>
  );
}
