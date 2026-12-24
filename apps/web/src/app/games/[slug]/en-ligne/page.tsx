import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { OnlineDuel } from "@/components/game/online-duel";
import { OnlineGolf } from "@/components/game/online-golf";

const PAGES = {
  "mini-golf-world": {
    title: "Mini Golf World en ligne",
    description: "Créez une salle et jouez au mini-golf en ligne avec 1 à 3 amis, chacun sur son appareil.",
    Component: OnlineGolf,
  },
  "lantern-duel": {
    title: "Lantern Duel en ligne",
    description: "Créez une salle et affrontez un ami en duel, chacun sur son appareil.",
    Component: OnlineDuel,
  },
} as const;

type Slug = keyof typeof PAGES;

export function generateStaticParams() {
  return Object.keys(PAGES).map((slug) => ({ slug }));
}

export const dynamicParams = false;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const page = PAGES[(await params).slug as Slug];
  return page ? { title: page.title, description: page.description, robots: { index: false } } : {};
}

export default async function OnlinePage({ params }: { params: Promise<{ slug: string }> }) {
  const page = PAGES[(await params).slug as Slug];
  if (!page) notFound();
  return (
    <Suspense>
      <page.Component />
    </Suspense>
  );
}
