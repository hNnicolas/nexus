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
        {f.title}. {f.description} {STATS.map((s) => `${s.label} ${f.stats[s.key]} sur 5`).join(", ")}. Techniques : {f.moves.tech.name}, {f.moves.rise.name}, {f.moves.rev.name}.
      </span>
    </label>
  );
}

/** Illustration d'un combattant : pose signature sur son emblème, à sa couleur. `flip` le tourne vers la gauche. */
export function FighterArt({ id, flip, priority, className = "" }: { id: FighterId; flip?: boolean; priority?: boolean; className?: string }) {
  const f = FIGHTERS[id];
  return (
    <div aria-hidden="true" className={`relative isolate aspect-[400/520] overflow-hidden rounded-3xl ${className}`} style={{ background: `radial-gradient(ellipse 80% 70% at 50% 40%, ${f.color}55, transparent 70%), #1b1534` }}>
      <span className="absolute inset-0 -z-10 grid place-items-center font-display text-[10rem] leading-none opacity-25 select-none sm:text-[13rem]" style={{ color: f.color }}>
        {f.emblem}
      </span>
      <Image src={`/images/games/lantern-duel/${id}-art.webp`} alt="" width={400} height={520} unoptimized priority={!!priority} className={`size-full object-contain ${flip ? "-scale-x-100" : ""}`} />
    </div>
  );
}

/** Combattant choisi, en grand sous la grille : le lecteur d'écran a déjà tout en description. */
export function FighterSummary({ id }: { id: FighterId }) {
  const f = FIGHTERS[id];
  return (
    <div aria-hidden="true" className="mt-3 flex items-end gap-4 rounded-3xl bg-ivory/5 p-3">
      <FighterArt id={id} className="w-32 shrink-0 sm:w-44" />
      <div className="min-w-0 pb-1">
        <p className="font-display text-3xl sm:text-4xl" style={{ color: f.color }}>
          {f.name} <span className="text-ivory/60">{f.emblem}</span>
        </p>
        <p className="text-sm text-ivory">{f.title}</p>
        <dl className="mt-2 grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1 text-xs text-silver">
          {STATS.map((s) => (
            <div key={s.key} className="contents">
              <dt>{s.label}</dt>
              <dd className="flex gap-0.5">
                {[1, 2, 3, 4, 5].map((n) => (
                  <span key={n} className={`h-1.5 w-4 rounded-full ${n <= f.stats[s.key] ? "" : "bg-ivory/15"}`} style={n <= f.stats[s.key] ? { background: f.color } : undefined} />
                ))}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-xs text-silver">
          {f.moves.tech.name} · {f.moves.rise.name} · {f.moves.rev.name} · {f.moves.super.name}
        </p>
      </div>
    </div>
  );
}

/** Face-à-face pendant le chargement du combat. */
export function Versus({ p1, p2 }: { p1: FighterId; p2: FighterId }) {
  return (
    <div className="grid w-full max-w-3xl grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-6">
      {([p1, p2] as const).map((id, i) => (
        <div key={i} className={`flex flex-col items-center gap-2 ${i ? "col-start-3" : ""}`}>
          <FighterArt id={id} flip={i === 1} priority className="w-full max-w-64" />
          <p className="font-display text-2xl sm:text-4xl" style={{ color: FIGHTERS[id].color }}>
            {FIGHTERS[id].name}
          </p>
        </div>
      ))}
      <p aria-hidden="true" className="col-start-2 row-start-1 font-display text-4xl text-[#ffd166] sm:text-6xl">
        VS
      </p>
    </div>
  );
}
