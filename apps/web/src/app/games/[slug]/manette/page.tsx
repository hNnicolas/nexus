import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { GolfController } from "@/components/game/golf-controller";

export function generateStaticParams() {
  return [{ slug: "mini-golf-world" }];
}

export const dynamicParams = false;

export const metadata: Metadata = {
  title: "Mini Golf World : manette",
  description: "Votre téléphone devient la manette d'une partie de mini-golf affichée sur un grand écran.",
  robots: { index: false },
};

export default async function ControllerPage({ params }: { params: Promise<{ slug: string }> }) {
  if ((await params).slug !== "mini-golf-world") notFound();
  return (
    <Suspense>
      <GolfController />
    </Suspense>
  );
}
