"use client";

import { useState, type ReactNode } from "react";
import {
  CHARACTER_NAMES,
  CHARACTER_PRICES,
  ITEMS,
  ITEM_IDS,
  SHOP,
  type ExploreState,
  type ExploreStats,
  type ItemCategory,
  type ItemId,
  type Quality,
} from "@nexus/kawaii-town";

export const yen = (n: number) => `${n.toLocaleString("fr-FR")} ¥`;

/** Fenêtre modale native : focus piégé, Échap pour fermer, retour du focus géré par l'appelant. */
export function Panel({
  register,
  id,
  title,
  onClose,
  children,
  wide = false,
}: {
  register(el: HTMLDialogElement | null): void;
  id: string;
  title: string;
  onClose(): void;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <dialog
      ref={register}
      aria-labelledby={id}
      onClose={onClose}
      className={`m-auto max-h-[88vh] overflow-y-auto rounded-3xl border border-[#f5afcb]/30 bg-[#2b1a2a] p-6 text-ivory shadow-2xl backdrop:bg-void/60 backdrop:backdrop-blur-sm ${
        wide ? "w-[min(46rem,calc(100%-1.5rem))]" : "w-[min(32rem,calc(100%-1.5rem))]"
      }`}
    >
      <div className="flex items-start justify-between gap-4">
        <h2 id={id} className="font-display text-3xl">
          {title}
        </h2>
        <button type="button" className="rounded-full bg-ivory/10 px-3 py-1.5 text-sm hover:bg-ivory/20" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>
          Fermer
        </button>
      </div>
      <div className="mt-4">{children}</div>
    </dialog>
  );
}

const CATEGORIES: { id: ItemCategory | "tout"; label: string }[] = [
  { id: "tout", label: "Tout" },
  { id: "collecte", label: "Collecte" },
  { id: "nourriture", label: "Nourriture" },
  { id: "potager", label: "Potager" },
  { id: "pêche", label: "Pêche" },
  { id: "quête", label: "Quête" },
  { id: "rare", label: "Rare" },
];

export function InventoryContent({ state, onUse, onDrop }: { state: ExploreState; onUse(id: ItemId): void; onDrop(id: ItemId): void }) {
  const [category, setCategory] = useState<ItemCategory | "tout">("tout");
  const [selected, setSelected] = useState<ItemId | null>(null);
  const owned = ITEM_IDS.filter((id) => (state.inventory[id] ?? 0) > 0 && (category === "tout" || ITEMS[id].category === category));
  const sel = selected && (state.inventory[selected] ?? 0) > 0 ? selected : null;
  const def = sel ? ITEMS[sel] : null;
  return (
    <>
      <div role="group" aria-label="Catégories" className="flex flex-wrap gap-1.5">
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={category === c.id}
            onClick={() => setCategory(c.id)}
            className="rounded-full border border-ivory/20 px-3 py-1 text-sm aria-pressed:border-[#f5afcb] aria-pressed:bg-[#f5afcb] aria-pressed:text-[#2b1a2a]"
          >
            {c.label}
          </button>
        ))}
      </div>
      {owned.length === 0 ? (
        <p className="mt-5 text-sm text-silver">Rien ici pour l&apos;instant. Ramassez des pétales, des fleurs et des pièces en vous promenant.</p>
      ) : (
        <ul aria-label="Objets du sac" className="mt-4 grid grid-cols-4 gap-2 sm:grid-cols-6">
          {owned.map((id) => (
            <li key={id}>
              <button
                type="button"
                aria-pressed={sel === id}
                aria-label={`${ITEMS[id].name}, ${state.inventory[id]}`}
                onClick={() => setSelected(id)}
                className="relative flex aspect-square w-full items-center justify-center rounded-2xl border border-ivory/15 bg-ivory/5 text-3xl aria-pressed:border-[#f5afcb] aria-pressed:bg-[#f5afcb]/20"
              >
                <span aria-hidden="true">{ITEMS[id].icon}</span>
                <span aria-hidden="true" className="absolute right-1.5 bottom-1 text-xs font-semibold">
                  {state.inventory[id]}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {def && sel && (
        <section aria-live="polite" className="mt-4 rounded-2xl bg-ivory/5 p-4">
          <h3 className="font-semibold">
            <span aria-hidden="true">{def.icon} </span>
            {def.name} × {state.inventory[sel]}
          </h3>
          <p className="text-sm text-silver">
            {def.rarity} · {def.category}
          </p>
          <p className="mt-1 text-sm">{def.description}</p>
          <div className="mt-3 flex gap-2">
            {(def.energy || def.boost || sel.startsWith("seed")) && (
              <button type="button" className="btn-primary" onClick={() => onUse(sel)}>
                {sel.startsWith("seed") ? "Planter" : def.boost ? "Boire" : "Manger"}
              </button>
            )}
            {def.category !== "quête" && (
              <button type="button" className="btn-ghost" onClick={() => onDrop(sel)}>
                Jeter un
              </button>
            )}
          </div>
        </section>
      )}
    </>
  );
}

const STATUS: Record<string, string> = { locked: "Verrouillée", available: "Disponible", active: "En cours", done: "Terminée" };

export function QuestContent({ state }: { state: ExploreState }) {
  return (
    <ol className="space-y-3">
      {state.quests.map((q) => (
        <li key={q.id} className={`rounded-2xl border p-4 ${q.status === "active" ? "border-[#f5afcb]" : "border-ivory/15"} ${q.status === "locked" ? "opacity-70" : ""}`}>
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="font-semibold">{q.status === "locked" ? "Mission mystère" : q.title}</h3>
            <span className="shrink-0 text-xs font-semibold tracking-wide uppercase">
              <span aria-hidden="true">{q.status === "done" ? "✓ " : q.status === "active" ? "● " : q.status === "available" ? "! " : "🔒 "}</span>
              {STATUS[q.status]}
            </span>
          </div>
          {q.status !== "locked" && <p className="mt-1 text-sm text-silver">{q.description}</p>}
          {q.step && <p className="mt-2 text-sm">➜ {q.step}</p>}
        </li>
      ))}
    </ol>
  );
}

export function ShopContent({
  state,
  onBuy,
  onSell,
  onBuyCharacter,
}: {
  state: ExploreState;
  onBuy(id: ItemId): void;
  onSell(id: ItemId): void;
  onBuyCharacter(i: number): void;
}) {
  const sellable = ITEM_IDS.filter((id) => ITEMS[id].sell && (state.inventory[id] ?? 0) > 0);
  const characters = Object.entries(CHARACTER_PRICES).map(([i, price]) => ({ i: Number(i), price }));
  return (
    <>
      <p className="text-sm">
        Votre bourse : <strong>{yen(state.yen)}</strong>
      </p>
      <h3 className="mt-4 font-semibold">Acheter</h3>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2">
        {SHOP.map((id) => (
          <li key={id} className="flex items-center justify-between gap-2 rounded-2xl bg-ivory/5 p-3">
            <span>
              <span aria-hidden="true">{ITEMS[id].icon} </span>
              {ITEMS[id].name}
              <span className="block text-xs text-silver">{ITEMS[id].description}</span>
            </span>
            <button type="button" className="btn-primary shrink-0 px-3 py-1.5 text-sm" disabled={state.yen < (ITEMS[id].price ?? 0)} onClick={() => onBuy(id)}>
              {yen(ITEMS[id].price ?? 0)}
              <span className="sr-only"> : acheter {ITEMS[id].name}</span>
            </button>
          </li>
        ))}
      </ul>
      <h3 className="mt-5 font-semibold">Vendre</h3>
      {sellable.length === 0 ? (
        <p className="mt-1 text-sm text-silver">Momo rachète pétales, fleurs et fraises : revenez avec votre récolte.</p>
      ) : (
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {sellable.map((id) => (
            <li key={id} className="flex items-center justify-between gap-2 rounded-2xl bg-ivory/5 p-3">
              <span>
                <span aria-hidden="true">{ITEMS[id].icon} </span>
                {ITEMS[id].name} × {state.inventory[id]}
              </span>
              <button type="button" className="btn-ghost shrink-0 px-3 py-1.5 text-sm" onClick={() => onSell(id)}>
                +{yen(ITEMS[id].sell ?? 0)}
                <span className="sr-only"> : vendre un {ITEMS[id].name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <h3 className="mt-5 font-semibold">Nouveaux amis</h3>
      <ul className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {characters.map(({ i, price }) => {
          const owned = state.unlocked.includes(i);
          return (
            <li key={i} className="flex items-center justify-between gap-2 rounded-2xl bg-ivory/5 p-3 text-sm">
              {CHARACTER_NAMES[i]}
              {owned ? (
                <span className="text-xs">✓ Débloqué</span>
              ) : (
                <button type="button" className="btn-ghost px-2 py-1 text-xs" disabled={state.yen < price} onClick={() => onBuyCharacter(i)}>
                  {yen(price)}
                  <span className="sr-only"> : débloquer {CHARACTER_NAMES[i]}</span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

const QUALITIES: { id: Quality; label: string }[] = [
  { id: "low", label: "Basse" },
  { id: "medium", label: "Moyenne" },
  { id: "high", label: "Haute" },
];

export function MenuContent({
  state,
  onCharacter,
  onQuality,
  debug,
  onDebug,
  assist,
  onAssist,
  children,
}: {
  state: ExploreState;
  onCharacter(i: number): void;
  onQuality(q: Quality): void;
  debug: boolean;
  onDebug(on: boolean): void;
  assist: boolean;
  onAssist(on: boolean): void;
  children: ReactNode;
}) {
  return (
    <>
      <div className="flex flex-wrap gap-2">{children}</div>
      <fieldset className="mt-5">
        <legend className="font-semibold">Personnage</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {state.unlocked
            .slice()
            .sort((a, b) => a - b)
            .map((i) => (
              <label key={i} className="cursor-pointer rounded-full border border-ivory/20 px-3 py-1 text-sm has-checked:border-[#f5afcb] has-checked:bg-[#f5afcb] has-checked:text-[#2b1a2a]">
                <input type="radio" name="sakura-character" className="sr-only" checked={state.character === i} onChange={() => onCharacter(i)} />
                {CHARACTER_NAMES[i]}
              </label>
            ))}
        </div>
      </fieldset>
      <fieldset className="mt-5">
        <legend className="font-semibold">Qualité graphique</legend>
        <div className="mt-2 flex gap-2">
          {QUALITIES.map((q) => (
            <label key={q.id} className="cursor-pointer rounded-full border border-ivory/20 px-3 py-1 text-sm has-checked:border-[#f5afcb] has-checked:bg-[#f5afcb] has-checked:text-[#2b1a2a]">
              <input type="radio" name="sakura-quality" className="sr-only" checked={state.quality === q.id} onChange={() => onQuality(q.id)} />
              {q.label}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="mt-5 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={assist} onChange={(e) => onAssist(e.target.checked)} />
        Pêche facile : zone plus large, poissons plus lents, touche plus longue
      </label>
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={debug} onChange={(e) => onDebug(e.target.checked)} />
        Afficher le diagnostic (F3)
      </label>
      <div className="mt-5 space-y-2 text-sm text-silver">
        <p>
          <strong className="text-ivory">Clavier</strong> : flèches, ZQSD ou WASD pour marcher, Maj pour courir, Espace pour sauter, E pour interagir (et pour ferrer puis mouliner à la pêche), I pour le sac, J pour les missions,
          M pour la carte, U et O pour tourner la caméra, C pour la replacer derrière vous, Échap pour ce menu.
        </p>
        <p>
          <strong className="text-ivory">Souris</strong> : glisser pour tourner la caméra, molette pour zoomer.
        </p>
        <p>
          <strong className="text-ivory">Manette</strong> : stick gauche pour marcher, stick droit pour la caméra, A pour sauter, gâchette droite pour courir.
        </p>
        <p>
          <strong className="text-ivory">Tactile</strong> : joystick en bas à gauche, boutons Sauter, Courir et Interagir à droite, glisser ailleurs pour tourner la caméra.
        </p>
      </div>
    </>
  );
}

export function DebugPanel({ stats }: { stats: ExploreStats }) {
  const rows: [string, string][] = [
    ["Images/s", String(stats.fps)],
    ["Image", `${stats.frameMs} ms`],
    ["Mise à jour CPU", `${stats.updateMs} ms`],
    ["Appels de dessin", String(stats.calls)],
    ["Triangles", stats.triangles.toLocaleString("fr-FR")],
    ["Géométries", String(stats.geometries)],
    ["Textures", String(stats.textures)],
    ["Décor regroupé", `${stats.batch.before} → ${stats.batch.after} maillages`],
  ];
  return (
    <section aria-label="Diagnostic" className="pointer-events-none absolute top-24 left-3 rounded-xl bg-void/80 p-3 font-mono text-xs">
      <dl className="grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-silver">{k}</dt>
            <dd className="text-right">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-1 max-w-48 text-[10px] text-silver">Mémoire GPU : non exposée par WebGL.</p>
    </section>
  );
}
