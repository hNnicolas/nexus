import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { GolfSalon } from "@/components/game/golf-salon";

export function generateStaticParams() {
  return [{ slug: "mini-golf-world" }];
}

export const dynamicParams = false;

export const metadata: Metadata = {
  title: "Mini Golf World : mode salon",
  description: "Affichez la partie sur un grand écran et jouez au mini-golf à plusieurs, chacun avec son téléphone comme manette.",
  robots: { index: false },
};

export default async function SalonPage({ params }: { params: Promise<{ slug: string }> }) {
  if ((await params).slug !== "mini-golf-world") notFound();
  return (
    <Suspense>
      <GolfSalon />
    </Suspense>
  );
}
