import Image from "next/image";
import { useId } from "react";
import { FIGHTERS, type FighterId } from "@nexus/lantern-duel";

const STATS = [
  { key: "power", label: "Puissance" },
  { key: "speed", label: "Vitesse" },
  { key: "range", label: "Portée" },
] as const;

export const CARD =
  "relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border-2 border-ivory/15 bg-ivory/5 has-checked:border-[#ffb46b] has-checked:bg-[#ffb46b]/10 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ivory";

/** Portrait et nom à l'écran ; titre, présentation, statistiques et techniques en description pour les lecteurs d'écran. */
export function FighterCard({ id, name, checked, onSelect }: { id: FighterId; name: string; checked: boolean; onSelect(): void }) {
  const f = FIGHTERS[id];
  const details = useId();
  return (
    <label className={CARD}>
      <input type="radio" name={name} value={id} checked={checked} onChange={onSelect} aria-label={f.name} aria-describedby={details} className="sr-only" />
      <Image
        src={`/images/games/lantern-duel/${id}.webp`}
        alt=""
        width={240}
        height={320}
        unoptimized
        className="aspect-3/4 w-full object-contain"
        style={{ background: `radial-gradient(ellipse 70% 55% at 50% 80%, ${f.color}66, transparent)` }}
      />
      <span aria-hidden="true" className="flex items-center gap-1.5 px-2 pb-2 text-sm font-semibold">
        <span className="size-2.5 shrink-0 rounded-full" style={{ background: f.color }} />
        <span className="truncate">{f.name}</span>
        {checked && <span className="ml-auto text-[#ffb46b]">✓</span>}
      </span>
      <span id={details} className="sr-only">
        {f.title}. {f.description} {STATS.map((s) => `${s.label} ${f.stats[s.key]} sur 5`).join(", ")}. Techniques : {f.moves.tech.name}, {f.moves.rise.name}.
      </span>
    </label>
  );
}

/** Rappel du combattant choisi, sous la grille : le lecteur d'écran l'a déjà en description. */
export function FighterSummary({ id }: { id: FighterId }) {
  const f = FIGHTERS[id];
  return (
    <p aria-hidden="true" className="mt-2 text-sm text-silver">
      <span className="font-semibold text-ivory">{f.title}</span> · {f.moves.tech.name} · {f.moves.rise.name}
    </p>
  );
}
