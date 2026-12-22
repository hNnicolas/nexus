import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { KartPlayer } from "@/components/game/kart-player";
import { KawaiiPlayer } from "@/components/game/kawaii-player";
import { MiniGolfPlayer } from "@/components/game/mini-golf-player";
import { GAMES, getGame } from "@/content/games";

export function generateStaticParams() {
  return GAMES.filter((g) => g.availability === "playable").map((g) => ({ slug: g.slug }));
}

export const dynamicParams = false;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const game = getGame((await params).slug);
  return game ? { title: `Jouer à ${game.title}`, robots: { index: false } } : {};
}

export default async function PlayPage({ params }: { params: Promise<{ slug: string }> }) {
  const game = getGame((await params).slug);
  if (!game || game.availability !== "playable") notFound();
  return (
    <Suspense>{game.slug === "kart-universe" ? <KartPlayer /> : game.slug === "kawaii-town" ? <KawaiiPlayer /> : <MiniGolfPlayer />}</Suspense>
  );
}
