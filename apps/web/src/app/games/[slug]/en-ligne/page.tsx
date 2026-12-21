import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { OnlineGolf } from "@/components/game/online-golf";

export function generateStaticParams() {
  return [{ slug: "mini-golf-world" }];
}

export const dynamicParams = false;

export const metadata: Metadata = {
  title: "Mini Golf World en ligne",
  description: "Créez une salle et jouez au mini-golf en ligne avec 1 à 3 amis, chacun sur son appareil.",
  robots: { index: false },
};

export default async function OnlinePage({ params }: { params: Promise<{ slug: string }> }) {
  if ((await params).slug !== "mini-golf-world") notFound();
  return (
    <Suspense>
      <OnlineGolf />
    </Suspense>
  );
}
