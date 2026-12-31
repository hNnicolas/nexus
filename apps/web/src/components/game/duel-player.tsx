"use client";

import Image from "next/image";
import Link from "next/link";
import { CARD, FighterCard, FighterSummary, Versus } from "./fighter-card";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from "react";
import { Btn, FIGHTERS, FIGHTER_IDS, fightScore, METER_MAX, ofName, ROUNDS_TO_WIN, STAGES, STAGE_IDS, type Difficulty, type DuelHandle, type Dummy, type DuelLink, type DuelMode, type DuelState, type FighterId, type Move, type MoveId, type RoundHow, type StageId } from "@nexus/lantern-duel";

const coarse = (cb: () => void) => {
  const mq = matchMedia("(pointer: coarse)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

type SetupMode = DuelMode | "arcade";
type Setup = { mode: SetupMode; p1: FighterId; p2: FighterId | "random"; stage: StageId | "random"; difficulty: Difficulty; dummy: Dummy };
/** Arcade : un tiers d'adversaires faciles, puis normaux, les derniers difficiles. */
const arcadeLevel = (at: number, total: number): Difficulty => (at < total * 0.3 ? "easy" : at < total * 0.7 ? "normal" : "hard");
/** Arcade : meilleur score par combattant, gardé sur l'appareil. */
const recordKey = (id: FighterId) => `nexus:duel:arcade:best:${id}`;
const recordListeners = new Set<() => void>();
const subscribeRecord = (cb: () => void) => {
  recordListeners.add(cb);
  addEventListener("storage", cb);
  return () => {
    recordListeners.delete(cb);
    removeEventListener("storage", cb);
  };
};
const readRecord = (id: FighterId) => {
  try {
    return Number(localStorage.getItem(recordKey(id))) || 0;
  } catch {
    return 0;
  }
};
const points = (n: number) => n.toLocaleString("fr-FR");
const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]!;
const DUMMIES: { id: Dummy; label: string }[] = [
  { id: "stand", label: "Immobile" },
  { id: "guard", label: "Garde haute" },
  { id: "low", label: "Garde basse" },
  { id: "mixed", label: "Garde changeante" },
  { id: "jump", label: "Saute" },
  { id: "cpu", label: "Riposte" },
];
const DIFFICULTIES: { id: Difficulty; label: string }[] = [
  { id: "easy", label: "Facile" },
  { id: "normal", label: "Normal" },
  { id: "hard", label: "Difficile" },
];

function FighterPicker({ name, legend, value, onChange, random }: { name: string; legend: string; value: string; onChange(v: string): void; random?: boolean }) {
  return (
    <fieldset>
      <legend className="font-semibold">{legend}</legend>
      <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
        {FIGHTER_IDS.map((id) => (
          <FighterCard key={id} id={id} name={name} checked={value === id} onSelect={() => onChange(id)} />
        ))}
        {random && (
          <label className={CARD}>
            <input type="radio" name={name} value="random" checked={value === "random"} onChange={() => onChange("random")} aria-label="Au hasard" aria-describedby={`${name}-random`} className="sr-only" />
            <span aria-hidden="true" className="grid aspect-3/4 w-full place-items-center text-5xl text-silver">?</span>
            <span className="flex items-center gap-1.5 px-2 pb-2 text-sm font-semibold">
              Au hasard
              {value === "random" && <span aria-hidden="true" className="ml-auto text-[#ffb46b]">✓</span>}
            </span>
            <span id={`${name}-random`} className="sr-only">
              Un adversaire tiré au sort à chaque combat.
            </span>
          </label>
        )}
      </div>
      {value in FIGHTERS && <FighterSummary id={value as FighterId} />}
    </fieldset>
  );
}

/** Ce qu'il faut savoir d'un coup pour le placer ou le parer. */
function traits(mv: Move): string {
  return [
    mv.projectile?.speed === 0 ? "piège posé au sol" : mv.projectile && (mv.projectile.y ?? 1) >= 1.2 ? "projectile haut" : mv.projectile ? "projectile" : null,
    mv.projectile?.back ? "revient vers le lanceur" : null,
    mv.level === "low" ? "à parer accroupi" : mv.level === "high" ? "plongeant, à parer debout" : null,
    mv.counter ? "pare et riposte au corps à corps" : null,
    mv.through ? "traverse l'adversaire" : null,
    mv.grab ? "saisie indégageable" : null,
    mv.armor ? "encaisse les coups" : null,
    mv.guardCrush ? "use la garde" : null,
    mv.knockdown && !mv.grab ? "met au sol" : null,
  ]
    .filter(Boolean)
    .join(", ");
}

/** Commandes de chaque coup du combattant, rappelées dans la pause. */
function MoveList({ id }: { id: FighterId }) {
  const m = FIGHTERS[id].moves;
  const own = (mv: Move) => (traits(mv) ? `${mv.name} (${traits(mv)})` : mv.name);
  const rows: [string, string][] = [
    [own(m.light), "J"],
    [own(m.heavy), "K"],
    [own(m.special), "L"],
    [own(m.tech), "U, ou ↓ ↘ → puis L"],
    [own(m.rise), "I, ou → ↓ ↘ puis L"],
    [own(m.rev), "↓ ↙ ← puis L, ou ← + L"],
    [own(m.command), "→ + K"],
    [own(m.super), "P, ou J + K à distance, jauge pleine"],
    ["Technique renforcée", "K en même temps que la technique (L, U ou I) : plus forte, un coup de plus, un quart de jauge"],
    [m.low.name, "S + J"],
    [m.sweep.name, "S + K (met au sol)"],
    [m.throw.name, "J + K au contact (arrière : derrière soi)"],
    ["Dégagement", "J + K dès la saisie"],
    ["Garde", "O, ou reculer ; basse avec bas"],
    ["Esquive", "O + direction, ou double appui"],
    ["Provocation", "Y : sans défense, entame la jauge de furie adverse"],
    ["Relevé rapide", "au sol, une touche ; avec arrière, en roulant (pas après une furie ou une projection)"],
    ["Étourdi ✶", "jauge pleine : marteler les touches"],
    ["Garde brisée ◈", "jauge vide : ouvert un instant"],
  ];
  return (
    <details className="mt-4 text-sm">
      <summary className="cursor-pointer font-semibold">Coups {ofName(FIGHTERS[id].name)}</summary>
      <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
        {rows.map(([name, keys]) => (
          <div key={name} className="contents">
            <dt>{name}</dt>
            <dd className="text-right text-silver">{keys}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

/**
 * Jauge accessible. `trail` : sous la barre, une traînée claire qui rattrape la valeur avec un temps de retard,
 * pour lire d'un coup d'œil les dégâts du dernier enchaînement (sans script : deux transitions décalées).
 */
function Bar({ label, value, max, valuetext, color, flip, trail, className = "h-2.5 roomy:h-4" }: { label: string; value: number; max: number; valuetext: string; color: string; flip?: boolean; trail?: boolean; className?: string }) {
  const width = `${Math.max(0, Math.min(1, value / max)) * 100}%`;
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-valuetext={valuetext} className={`relative flex-1 overflow-hidden rounded-full bg-ivory/15 ring-1 ring-ivory/20 ${className}`}>
      {trail && <div className={`absolute inset-y-0 bg-[#ff9d5c] transition-[width] delay-500 duration-500 ease-in motion-reduce:delay-0 motion-reduce:duration-0 ${flip ? "right-0" : "left-0"}`} style={{ width }} />}
      <div className={`absolute inset-y-0 transition-[width] duration-100 motion-reduce:duration-0 ${flip ? "right-0" : "left-0"}`} style={{ width, background: color }} />
    </div>
  );
}

const HOW: Record<RoundHow, { mark: string; label: string }> = {
  ko: { mark: "K", label: "K.-O." },
  perfect: { mark: "P", label: "parfait" },
  super: { mark: "F", label: "achevé par la furie" },
  time: { mark: "T", label: "au temps" },
  draw: { mark: "É", label: "égalité" },
};

/** Manches gagnées : une lanterne pleine marquée de son issue (K.-O., parfait, furie, temps), vide pour celles qui restent. */
function RoundPips({ won, flip }: { won: RoundHow[]; flip?: boolean }) {
  return (
    <span aria-hidden="true" className={`flex gap-0.5 ${flip ? "flex-row-reverse" : ""}`}>
      {Array.from({ length: ROUNDS_TO_WIN }, (_, k) => (
        <span key={k} className={`grid size-3.5 place-items-center rounded-full border border-[#ffb46b] text-[0.55rem] leading-none font-bold roomy:size-4 ${won[k] ? "bg-[#ffb46b] text-[#1b1534]" : ""}`}>
          {won[k] ? HOW[won[k]].mark : ""}
        </span>
      ))}
    </span>
  );
}

const seconds = (n: number) => n.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const ARROWS: Record<number, string> = { 1: "↙", 2: "↓", 3: "↘", 4: "←", 5: "·", 6: "→", 7: "↖", 8: "↑", 9: "↗" };

/** Entraînement : données du dernier coup et historique des entrées du joueur 1. */
function TrainingPanel({ state }: { state: DuelState }) {
  const f = state.frames;
  const adv = f?.advantage;
  return (
    <aside aria-label="Données d'entraînement" className="pointer-events-none absolute top-60 left-[max(0.5rem,env(safe-area-inset-left))] hidden w-44 flex-col gap-2 text-xs roomy:flex">
      <section aria-labelledby="duel-frames" className="rounded-xl bg-void/65 p-2 backdrop-blur">
        <h2 id="duel-frames" className="font-semibold text-silver">
          Dernier coup
        </h2>
        {f ? (
          <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-2 tabular-nums">
            <dt className="col-span-2 truncate font-semibold text-ivory">
              {f.move} {f.blocked ? "(paré)" : ""}
            </dt>
            <dt>Mise en route</dt>
            <dd>{f.startup} im.</dd>
            <dt>Dégâts</dt>
            <dd>{f.damage}</dd>
            <dt>Avantage</dt>
            <dd className={adv == null ? "" : adv >= 0 ? "text-[#9ff0b0]" : "text-[#ff8b8b]"}>
              {f.note === "knockdown" ? "à terre" : f.note === "dizzy" ? "étourdi" : adv == null ? "—" : `${adv > 0 ? "+" : adv < 0 ? "−" : "±"}${Math.abs(adv)}`}
            </dd>
          </dl>
        ) : (
          <p className="mt-1 text-silver">Portez un coup pour voir ses images.</p>
        )}
      </section>
      <section aria-labelledby="duel-inputs" className="rounded-xl bg-void/65 p-2 backdrop-blur">
        <h2 id="duel-inputs" className="font-semibold text-silver">
          Entrées
        </h2>
        <ol aria-hidden="true" className="mt-1 flex flex-col gap-0.5 font-mono tabular-nums">
          {state.inputs.slice(0, 8).map((it, k) => (
            <li key={state.inputs.length - k} className={`flex gap-2 ${k ? "text-ivory/70" : "text-ivory"}`}>
              <span className="w-5 text-right text-silver">{it.frames}</span>
              <span className="w-4 text-center">{ARROWS[it.dir]}</span>
              <span className="text-[#ffd166]">{it.buttons}</span>
            </li>
          ))}
        </ol>
      </section>
    </aside>
  );
}

const STATUS = { dizzy: "Étourdi", broken: "Garde brisée" } as const;

const PAD: { label: string; mask: number; cls: string }[] = [
  { label: "Haut (sauter)", mask: Btn.up, cls: "col-start-2" },
  { label: "Gauche", mask: Btn.left, cls: "col-start-1 row-start-2" },
  { label: "Droite", mask: Btn.right, cls: "col-start-3 row-start-2" },
  { label: "Bas (s’accroupir ; avec arrière : garde basse)", mask: Btn.down, cls: "col-start-2 row-start-3" },
  { label: "Provocation (sans défense ; entame la jauge de furie adverse)", mask: Btn.taunt, cls: "col-start-3 row-start-1 text-[0.65rem] font-semibold" },
];
/** Boutons d'attaque tactiles : le nom du coup du combattant choisi est lu par les lecteurs d'écran. */
const ATTACKS: { move: MoveId; label: string; short: string; mask: number }[] = [
  { move: "light", label: "Coup rapide", short: "Rapide", mask: Btn.light },
  { move: "heavy", label: "Coup fort", short: "Fort", mask: Btn.heavy },
  { move: "special", label: "Attaque spéciale", short: "Spécial", mask: Btn.special },
  { move: "tech", label: "Technique", short: "Tech.", mask: Btn.tech },
  { move: "rise", label: "Technique d'envol", short: "Envol", mask: Btn.rise },
  { move: "super", label: "Furie (jauge pleine)", short: "Furie", mask: Btn.super },
  { move: "throw", label: "Projection (au contact, ou dégagement si saisi)", short: "Proj.", mask: Btn.light | Btn.heavy },
];
const DEFENSE = [{ label: "Garde (avec une direction : esquive ; avec bas : garde basse)", short: "Garde", mask: Btn.guard }];

/** Combat en ligne : configuration fixée par la salle, entrées relayées par `link`. */
export interface OnlineFight {
  p1: FighterId;
  p2: FighterId;
  stage: StageId;
  /** Change à chaque combat de la salle. */
  key: number;
  link: DuelLink;
  /** Message sur l'état de la connexion (adversaire parti, reconnexion…). */
  notice: string | null;
  onRematch(): void;
  onLeave(): void;
}

export function DuelPlayer({ online }: { online?: OnlineFight } = {}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<DuelHandle | null>(null);
  const pauseRef = useRef<HTMLDialogElement>(null);
  const touchRef = useRef(new Map<number, number>());
  const [setup, setSetup] = useState<Setup>({ mode: "cpu", p1: "tetsu", p2: "random", stage: "random", difficulty: "normal", dummy: "stand" });
  const [localFight, setFight] = useState<{ p1: FighterId; p2: FighterId; stage: StageId; key: number; difficulty?: Difficulty } | null>(null);
  /** Arcade : ordre des adversaires et rang du combat en cours. */
  const [ladder, setLadder] = useState<{ order: FighterId[]; at: number; banked: number; continues: number } | null>(null);
  const fight = online ? { p1: online.p1, p2: online.p2, stage: online.stage, key: online.key } : localFight;
  const fightKey = fight?.key ?? null;
  const [state, setState] = useState<DuelState | null>(null);
  const [error, setError] = useState<"webgl" | "assets" | "crash" | null>(null);
  const [muted, setMuted] = useState(false);
  const helpId = useId();
  const touchDevice = useSyncExternalStore(
    coarse,
    () => matchMedia("(pointer: coarse)").matches,
    () => false,
  );

  useEffect(() => {
    const host = hostRef.current;
    if (!fight || !host) return;
    let disposed = false;
    import("@nexus/lantern-duel")
      .then(({ mountDuel }) => {
        if (disposed) return;
        handleRef.current = mountDuel(host, {
          assetBase: "/assets/lantern-duel",
          p1: fight.p1,
          p2: fight.p2,
          stage: fight.stage,
          mode: online ? "versus" : setup.mode === "arcade" ? "cpu" : setup.mode,
          ...(online ? { link: online.link } : {}),
          difficulty: localFight?.difficulty ?? setup.difficulty,
          dummy: setup.dummy,
          reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
          touch: matchMedia("(pointer: coarse)").matches,
          onState: (s) => !disposed && setState(s),
          onError: (e) => !disposed && setError(e),
        });
        host.focus();
      })
      .catch((err: unknown) => {
        console.error(err);
        if (!disposed) setError("crash");
      });
    return () => {
      disposed = true;
      handleRef.current?.dispose();
      handleRef.current = null;
    };
    // La configuration est figée au lancement du combat (`fight.key`).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fightKey]);

  useEffect(() => handleRef.current?.setMuted(muted), [muted, state?.phase]);

  const over = state?.phase === "over";
  const arcade = !online && setup.mode === "arcade" ? ladder : null;
  const arcadeWon = !!arcade && over && state?.winner === 0;
  const arcadeDone = arcadeWon && arcade.at === arcade.order.length - 1;
  const earned = arcadeWon ? fightScore(state.results) : null;
  const arcadeTotal = (arcade?.banked ?? 0) + (earned?.total ?? 0);
  const record = useSyncExternalStore(subscribeRecord, () => readRecord(setup.p1), () => 0);
  useEffect(() => {
    if (!arcadeDone || arcadeTotal <= readRecord(setup.p1)) return;
    try {
      localStorage.setItem(recordKey(setup.p1), String(arcadeTotal));
    } catch {
      return;
    }
    for (const cb of recordListeners) cb();
  }, [arcadeDone, arcadeTotal, setup.p1]);

  const stageFor = () => (setup.stage === "random" ? pick(STAGE_IDS) : setup.stage);
  const launchArcade = (order: FighterId[], at: number, banked = 0, continues = 0) => {
    setState(null);
    setError(null);
    setLadder({ order, at, banked, continues });
    setFight({ p1: setup.p1, p2: order[at]!, stage: stageFor(), key: Date.now(), difficulty: arcadeLevel(at, order.length) });
  };
  const start = () => {
    const others = FIGHTER_IDS.filter((id) => id !== setup.p1);
    if (setup.mode === "arcade") {
      const order = [...others];
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [order[i], order[j]] = [order[j]!, order[i]!];
      }
      return launchArcade(order, 0);
    }
    setLadder(null);
    const p2 = setup.p2 === "random" ? pick(others) : setup.p2;
    setState(null);
    setError(null);
    setFight({ p1: setup.p1, p2, stage: stageFor(), key: Date.now() });
  };
  const backToSelect = () => {
    pauseRef.current?.close();
    setFight(null);
    setState(null);
  };
  const openPause = () => {
    const d = pauseRef.current;
    // En ligne, une pause figerait aussi l'adversaire.
    if (!d || d.open || state?.phase === "over" || online) return;
    handleRef.current?.setPaused(true);
    d.showModal();
    d.querySelector<HTMLElement>("[data-autofocus]")?.focus();
  };
  const rematch = () => {
    pauseRef.current?.close();
    handleRef.current?.rematch();
  };

  const pushTouch = () => {
    let mask = 0;
    for (const m of touchRef.current.values()) mask |= m;
    handleRef.current?.setTouch(mask);
  };
  const press = (mask: number) => ({
    onPointerDown: (e: ReactPointerEvent) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      touchRef.current.set(e.pointerId, mask);
      pushTouch();
    },
    onPointerUp: (e: ReactPointerEvent) => {
      touchRef.current.delete(e.pointerId);
      pushTouch();
    },
    onPointerCancel: (e: ReactPointerEvent) => {
      touchRef.current.delete(e.pointerId);
      pushTouch();
    },
  });

  if (!fight) {
    return (
      <main id="contenu" className="min-h-screen bg-[#1b1534] text-ivory">
        <div className="mx-auto max-w-5xl px-5 py-8">
          <p className="eyebrow">Jeu de combat</p>
          <h1 className="font-display mt-2 text-5xl sm:text-6xl">Lantern Duel</h1>
          <p className="mt-3 max-w-2xl text-silver">Deux manches gagnantes, 99 secondes chacune, dans un dojo éclairé aux lanternes.</p>
          <form
            className="mt-6 space-y-6"
            onSubmit={(e) => {
              e.preventDefault();
              start();
            }}
          >
            <fieldset>
              <legend className="font-semibold">Mode</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {(
                  [
                    ["cpu", "Contre l'ordinateur"],
                    ["versus", "À deux sur le même clavier"],
                    ["arcade", "Arcade"],
                    ["training", "Entraînement"],
                  ] as const
                ).map(([id, label]) => (
                  <label key={id} className="cursor-pointer rounded-full border border-ivory/20 px-4 py-2 text-sm has-checked:border-[#ffb46b] has-checked:bg-[#ffb46b] has-checked:text-[#1b1534] has-focus-visible:outline-2 has-focus-visible:outline-ivory">
                    <input type="radio" name="duel-mode" className="sr-only" checked={setup.mode === id} onChange={() => setSetup((s) => ({ ...s, mode: id, p2: id !== "cpu" && id !== "arcade" && s.p2 === "random" ? "brann" : s.p2 }))} />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
            <p className="text-sm text-silver">
              Chacun sur son appareil ?{" "}
              <Link href="/games/lantern-duel/en-ligne" className="text-ivory underline underline-offset-4">
                Duel en ligne
              </Link>
            </p>
            <FighterPicker name="duel-p1" legend="Joueur 1 : votre combattant" value={setup.p1} onChange={(v) => setSetup((s) => ({ ...s, p1: v as FighterId }))} />
            {setup.mode === "arcade" ? (
              <p className="rounded-2xl bg-ivory/5 p-4 text-sm">Les {FIGHTER_IDS.length - 1} autres combattants à la suite, dans le désordre : faciles d’abord, de plus en plus coriaces. Une défaite se rejoue. Chaque manche gagnée rapporte des points, avec des bonus de santé, de temps, de parfait et de furie.
                {record > 0 && <span className="mt-1 block text-[#ffe0b0]">Record avec {FIGHTERS[setup.p1].name} : {points(record)} points</span>}
              </p>
            ) : (
              <FighterPicker
                name="duel-p2"
                legend={setup.mode === "cpu" ? "Adversaire" : setup.mode === "training" ? "Partenaire d'entraînement" : "Joueur 2 : son combattant"}
                value={setup.p2}
                random={setup.mode === "cpu"}
                onChange={(v) => setSetup((s) => ({ ...s, p2: v as Setup["p2"] }))}
              />
            )}
            <fieldset>
              <legend className="font-semibold">Arène</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {[...STAGE_IDS, "random" as const].map((id) => {
                  const st = id === "random" ? null : STAGES[id];
                  return (
                    <label key={id} className="cursor-pointer rounded-2xl border-2 border-ivory/15 bg-ivory/5 p-3 has-checked:border-[#ffb46b] has-checked:bg-[#ffb46b]/10 has-focus-visible:outline-2 has-focus-visible:outline-ivory">
                      <input type="radio" name="duel-stage" value={id} checked={setup.stage === id} onChange={() => setSetup((s) => ({ ...s, stage: id }))} className="sr-only" />
                      <span className="flex items-center gap-2 font-semibold">
                        <span aria-hidden="true" className="size-3 rounded-full border border-ivory/40" style={{ background: st?.sky ?? "conic-gradient(#1b1534, #3a2140, #16213a, #241838)" }} />
                        {st?.name ?? "Au hasard"}
                        {setup.stage === id && <span className="ml-auto text-xs text-[#ffb46b]">✓ choisie</span>}
                      </span>
                      <span className="mt-1 block text-sm">{st?.blurb ?? "Une arène tirée au sort à chaque combat."}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
            {setup.mode === "training" && (
              <fieldset>
                <legend className="font-semibold">Partenaire</legend>
                <p className="mt-1 text-sm text-silver">Ni chrono ni K.-O. : la santé revient au calme et la furie reste pleine.</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {DUMMIES.map((d) => (
                    <label key={d.id} className="cursor-pointer rounded-full border border-ivory/20 px-4 py-2 text-sm has-checked:border-[#ffb46b] has-checked:bg-[#ffb46b] has-checked:text-[#1b1534] has-focus-visible:outline-2 has-focus-visible:outline-ivory">
                      <input type="radio" name="duel-dummy" className="sr-only" checked={setup.dummy === d.id} onChange={() => setSetup((s) => ({ ...s, dummy: d.id }))} />
                      {d.label}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            {setup.mode === "cpu" && (
              <fieldset>
                <legend className="font-semibold">Difficulté</legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {DIFFICULTIES.map((d) => (
                    <label key={d.id} className="cursor-pointer rounded-full border border-ivory/20 px-4 py-2 text-sm has-checked:border-[#ffb46b] has-checked:bg-[#ffb46b] has-checked:text-[#1b1534] has-focus-visible:outline-2 has-focus-visible:outline-ivory">
                      <input type="radio" name="duel-difficulty" className="sr-only" checked={setup.difficulty === d.id} onChange={() => setSetup((s) => ({ ...s, difficulty: d.id }))} />
                      {d.label}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <section aria-labelledby="duel-controls" className="rounded-2xl bg-ivory/5 p-4 text-sm">
              <h2 id="duel-controls" className="font-semibold">
                Commandes
              </h2>
              <dl className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-[auto_1fr]">
                <dt className="text-silver">Joueur 1</dt>
                <dd>ZQSD ou WASD pour bouger{setup.mode !== "versus" ? " (ou les flèches)" : ""}, J coup rapide, K coup fort, L spéciale, U technique, I technique d’envol, arrière + L technique du revers, avant + K coup plongeant, K avec une technique pour la renforcer (un quart de jauge), O garde, P furie, Y provocation, J + K projection au contact</dd>
                {setup.mode === "versus" && (
                  <>
                    <dt className="text-silver">Joueur 2</dt>
                    <dd>Flèches pour bouger, 1 coup rapide, 2 coup fort, 3 spéciale, 4 technique, 5 technique d’envol, 0 garde, 6 furie, 7 provocation, 1 + 2 projection au contact</dd>
                  </>
                )}
                <dt className="text-silver">Défense</dt>
                <dd>Touche de garde tenue, ou reculer, pour se protéger : debout contre les attaques sautées, accroupi (bas + arrière) contre les coups bas et les balayages ; une projection ne se pare pas, rapide + fort dès la saisie la dégage. Garde + direction ou double appui d’une direction pour esquiver ; haut pour sauter, bas pour s’accroupir</dd>
                <dt className="text-silver">Manette</dt>
                <dd>Stick ou croix, A sauter, X rapide, Y fort, B spéciale, LB technique, LT envol, RB furie, RT garde, Select provocation, X + Y projection au contact</dd>
                <dt className="text-silver">Techniques</dt>
                <dd>Quart de cercle bas → avant + spéciale (ou avant + spéciale) : technique ; avant, bas, bas-avant + spéciale (ou bas + spéciale) : envol ; deux quarts de cercle + spéciale, jauge pleine : furie</dd>
                <dt className="text-silver">Enchaînements</dt>
                <dd>Sur un coup qui porte : jusqu’à trois coups rapides, puis un coup fort, puis une spéciale ou une technique ; la furie conclut n’importe quel coup. Frapper un adversaire en pleine attaque est un contre, plus fort.</dd>
                <dt className="text-silver">Écran tactile</dt>
                <dd>Croix à gauche ; à droite, sept boutons d’attaque, dont un par technique, la furie et la projection, et la garde (avec une direction : esquive)</dd>
              </dl>
            </section>
            <div className="flex flex-wrap gap-3">
              <button type="submit" className="btn-primary">
                Combattre
              </button>
              <Link href="/games/lantern-duel" className="btn-ghost">
                Retour à la fiche du jeu
              </Link>
            </div>
          </form>
        </div>
      </main>
    );
  }

  const phase = state?.phase ?? "loading";
  const [a, b] = state?.fighters ?? [];
  /** Issues des manches gagnées par un joueur (une égalité compte pour les deux). */
  const wonBy = (i: number) => (state?.results ?? []).filter((r) => r.winner === i || r.winner === null).map((r) => r.how);
  const training = !online && setup.mode === "training";

  return (
    <main id="contenu" className="fixed inset-0 bg-[#1b1534] text-ivory select-none">
      <h1 className="sr-only">Lantern Duel</h1>
      <div
        key={fight.key}
        ref={hostRef}
        tabIndex={0}
        role="application"
        aria-roledescription="arène de combat en 3D"
        aria-label="Arène de Lantern Duel"
        aria-describedby={helpId}
        className="absolute inset-0 touch-none focus-visible:outline-none"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            openPause();
          }
        }}
      />
      <p id={helpId} className="sr-only">
        {online
          ? "ZQSD ou les flèches pour bouger, S pour s’accroupir, J, K et L pour attaquer, U et I pour les techniques, arrière + L pour la technique du revers, avant + K pour le coup plongeant, K en même temps qu’une technique pour la renforcer, P pour la furie, J + K au contact pour projeter, Y pour provoquer. O ou reculer pour se mettre en garde, avec bas pour la garde basse, O + direction pour esquiver. Duel en ligne : pas de pause."
          : "Joueur 1 : ZQSD pour bouger, S pour s’accroupir, J, K et L pour attaquer, U et I pour les techniques, arrière + L pour la technique du revers, avant + K pour le coup plongeant, K en même temps qu’une technique pour la renforcer, P pour la furie, J + K au contact pour projeter, Y pour provoquer. O ou reculer pour se mettre en garde, avec bas pour la garde basse, O + direction pour esquiver. Les coups qui portent s’enchaînent : rapide, fort, puis technique. En entraînement, R enregistre une séquence du partenaire et T la fait rejouer. Échap pour la pause."}
      </p>

      {a && b && phase !== "loading" && (
        <header className="pointer-events-none absolute inset-x-0 top-0 grid grid-cols-[1fr_auto_1fr] items-start gap-2 p-[max(0.5rem,env(safe-area-inset-top))] px-[max(0.5rem,env(safe-area-inset-left))] roomy:gap-3 roomy:p-5">
          {[a, b].map((f, i) => (
            <section key={i} aria-label={`Joueur ${i + 1} : ${f.name}`} className={`rounded-xl bg-void/60 px-2 py-1 backdrop-blur roomy:rounded-2xl roomy:bg-void/70 roomy:p-3 ${i ? "col-start-3 text-right" : ""}`}>
              <div className={`flex items-center gap-2 ${i ? "flex-row-reverse" : ""}`}>
                <span aria-hidden="true" className="hidden size-12 shrink-0 overflow-hidden rounded-lg ring-1 ring-ivory/25 roomy:block" style={{ background: `radial-gradient(circle at 50% 30%, ${FIGHTERS[f.id].color}88, #1b1534)` }}>
                  <Image src={`/images/games/lantern-duel/${f.id}.webp`} alt="" width={240} height={320} unoptimized className={`size-full origin-[50%_8%] object-cover object-top ${i ? "scale-y-[2.3] -scale-x-[2.3]" : "scale-[2.3]"}`} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className={`flex items-center gap-1.5 text-xs font-semibold roomy:text-sm ${i ? "flex-row-reverse" : ""}`}>
                    <span className="truncate">{f.name}</span>
                    {!training && (
                      <>
                        <RoundPips won={wonBy(i)} flip={!!i} />
                        <span className="sr-only">
                          , manches gagnées : {f.rounds} sur {ROUNDS_TO_WIN}
                          {wonBy(i).length ? ` (${wonBy(i).map((h) => HOW[h].label).join(", ")})` : ""}
                        </span>
                      </>
                    )}
                    {f.status && (
                      <span className={`rounded px-1 text-[0.65rem] font-bold tracking-wide uppercase motion-safe:animate-pulse ${f.status === "dizzy" ? "bg-[#ffe27a] text-[#1b1534]" : "bg-[#8fd3ff] text-[#1b1534]"}`}>{STATUS[f.status]}</span>
                    )}
                  </p>
                  <Bar label={`Santé ${ofName(f.name)}`} value={f.hp} max={f.max} valuetext={`${f.hp} sur ${f.max}`} color={f.hp / f.max < 0.3 ? "#ff6b6b" : f.hp / f.max < 0.6 ? "#f4e07a" : "#9ff0b0"} flip={!!i} trail className="mt-0.5 h-3 roomy:h-4" />
                  <div className={`mt-1 grid grid-cols-2 gap-1.5 ${i ? "[direction:rtl]" : ""}`}>
                    <span className="flex items-center gap-1">
                      <span aria-hidden="true" title="Étourdissement" className="text-[0.6rem] leading-none text-[#c9a7ff]">
                        ✶
                      </span>
                      <Bar
                      label={`Étourdissement ${ofName(f.name)}`}
                      value={f.stun}
                      max={100}
                      valuetext={f.status === "dizzy" ? "étourdi" : `${f.stun} %`}
                      color="#c9a7ff"
                      flip={!!i}
                        className="h-1 roomy:h-1.5"
                      />
                    </span>
                    <span className="flex items-center gap-1">
                      <span aria-hidden="true" title="Garde" className="text-[0.6rem] leading-none text-[#8fd3ff]">
                        ◈
                      </span>
                      <Bar label={`Garde ${ofName(f.name)}`} value={f.guard} max={100} valuetext={f.status === "broken" ? "brisée" : `${f.guard} %`} color="#8fd3ff" flip={!!i} className="h-1 roomy:h-1.5" />
                    </span>
                  </div>
                  <div className={`mt-1 flex w-2/3 items-center gap-1 roomy:w-1/2 ${i ? "ml-auto flex-row-reverse" : ""}`}>
                    <Bar
                      label={`Furie ${ofName(f.name)}`}
                      value={f.meter}
                      max={METER_MAX}
                      valuetext={f.meter >= METER_MAX ? "pleine : furie disponible" : `${Math.floor((f.meter / METER_MAX) * 100)} %`}
                      color="#ffb46b"
                      flip={!!i}
                    />
                    {f.meter >= METER_MAX && (
                      <span aria-hidden="true" className="text-sm leading-none text-[#ffb46b] motion-safe:animate-pulse">
                        ⚡
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </section>
          ))}
          <div className="col-start-2 row-start-1 flex flex-col items-center gap-1">
            <p aria-label={training ? "Sans limite de temps" : `Temps restant : ${state?.timer ?? 0} secondes`} className="rounded-xl bg-void/60 px-2 py-0.5 text-center font-display text-xl tabular-nums backdrop-blur roomy:rounded-2xl roomy:bg-void/70 roomy:px-3 roomy:py-2 roomy:text-3xl">
              {training ? "∞" : state?.timer}
            </p>
            {arcade && (
              <p className="rounded-full bg-void/60 px-2 text-xs tabular-nums backdrop-blur">
                <span className="sr-only">Arcade : combat </span>
                {arcade.at + 1}/{arcade.order.length}
                {arcade.banked > 0 && ` · ${points(arcade.banked)} points`}
              </p>
            )}
            {!over && (
              <div className="pointer-events-auto flex gap-1">
                <button type="button" aria-pressed={muted} className="min-h-11 min-w-11 rounded-full bg-void/60 px-2 text-xs font-semibold backdrop-blur roomy:px-3 roomy:text-sm" onClick={() => setMuted((m) => !m)}>
                  <span aria-hidden="true">{muted ? "🔇" : "🔊"}</span>
                  <span className="sr-only roomy:not-sr-only roomy:ml-1">Couper le son</span>
                </button>
                {!online && (
                  <button type="button" className="min-h-11 min-w-11 rounded-full bg-void/60 px-2 text-xs font-semibold backdrop-blur roomy:px-3 roomy:text-sm" aria-keyshortcuts="Escape" onClick={openPause}>
                    <span aria-hidden="true">❚❚</span>
                    <span className="sr-only roomy:not-sr-only roomy:ml-1">Pause</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </header>
      )}

      {state?.banner && (
        <p aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-1/4 px-4 text-center font-display text-4xl text-[#ffe0b0] drop-shadow-[0_4px_8px_rgba(0,0,0,0.8)] roomy:text-7xl">
          {state.banner}
        </p>
      )}
      {state?.combo && (
        <p aria-hidden="true" className={`pointer-events-none absolute top-24 font-display text-xl text-[#ffd166] roomy:top-44 roomy:text-2xl ${state.combo.who === 0 ? "left-5" : "right-5"}`}>
          ×{state.combo.hits}
          {training && <span className="block font-sans text-sm text-ivory">{state.combo.damage} dégâts</span>}
        </p>
      )}
      <p className="sr-only" role="status" aria-live="polite">
        {state?.announce ?? ""}
      </p>
      {training && state && phase === "fight" && <TrainingPanel state={state} />}
      {training && state && state.recorder.mode !== "idle" && (
        <p role="status" className="pointer-events-none absolute inset-x-0 top-28 mx-auto w-fit rounded-full bg-void/80 px-3 py-1 text-sm font-semibold backdrop-blur roomy:top-36">
          {state.recorder.mode === "recording" ? (
            <>
              <span aria-hidden="true" className="text-[#ff6b6b] motion-safe:animate-pulse">
                ●{" "}
              </span>
              Enregistrement : vous pilotez le partenaire · {seconds(state.recorder.seconds)} s (R pour arrêter)
            </>
          ) : (
            <>
              <span aria-hidden="true">▶ </span>Le partenaire rejoue {seconds(state.recorder.seconds)} s en boucle (T pour arrêter)
            </>
          )}
        </p>
      )}

      {touchDevice && phase === "fight" && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between px-[max(0.75rem,env(safe-area-inset-left))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="pointer-events-auto grid grid-cols-3 grid-rows-3 gap-0.5 opacity-80">
            {PAD.map((p) => (
              <button key={p.label} type="button" aria-label={p.label} {...press(p.mask)} className={`size-12 touch-none rounded-xl bg-void/45 active:bg-ivory/30 [@media(max-height:420px)]:size-11 ${p.cls}`}>
                <span aria-hidden="true">{p.mask === Btn.taunt ? "Provoc" : p.mask === Btn.up ? "▲" : p.mask === Btn.down ? "▼" : p.mask === Btn.left ? "◀" : "▶"}</span>
              </button>
            ))}
          </div>
          <div className="pointer-events-auto grid grid-cols-3 gap-1.5 opacity-85">
            {ATTACKS.map((t) => (
              <button
                key={t.label}
                type="button"
                aria-label={`${t.label} : ${FIGHTERS[fight.p1].moves[t.move].name}`}
                {...press(t.mask)}
                className={`size-13 touch-none rounded-full text-xs font-semibold active:bg-ivory/30 [@media(max-height:420px)]:size-11 ${t.move === "super" ? (a && a.meter >= METER_MAX ? "bg-[#ffb46b]/80 text-[#1b1534]" : "bg-void/45 text-ivory/60") : "bg-void/45"}`}
              >
                {t.short}
              </button>
            ))}
            {DEFENSE.map((d) => (
              <button key={d.label} type="button" aria-label={d.label} {...press(d.mask)} className="col-span-2 h-11 touch-none rounded-full border-2 border-[#8fd3ff]/70 bg-void/60 text-xs font-semibold active:bg-ivory/30 [@media(max-height:420px)]:h-10">
                {d.short}
              </button>
            ))}
          </div>
        </div>
      )}

      {!error && phase === "loading" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#1b1534] p-6">
          <h2 className="sr-only">
            Préparation du combat : {FIGHTERS[fight.p1].name} contre {FIGHTERS[fight.p2].name}
          </h2>
          <Versus p1={fight.p1} p2={fight.p2} />
          <p className="text-sm text-silver">Préparation du dojo…</p>
          <div role="progressbar" aria-label="Chargement du combat" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((state?.loaded ?? 0) * 100)} className="h-2 w-64 overflow-hidden rounded-full bg-ivory/15">
            <div className="h-full bg-[#ffb46b]" style={{ width: `${(state?.loaded ?? 0) * 100}%` }} />
          </div>
        </div>
      )}

      {error && (
        <section role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#1b1534] p-6 text-center">
          <h2 className="font-display text-3xl">Le combat ne peut pas démarrer</h2>
          <p className="max-w-md text-silver">
            {error === "webgl" ? "Votre navigateur ne prend pas en charge WebGL 2, nécessaire à la 3D." : "Les modèles 3D n'ont pas pu être chargés. Vérifiez votre connexion puis réessayez."}
          </p>
          <button type="button" className="btn-primary" onClick={online ? online.onLeave : backToSelect}>
            {online ? "Quitter la salle" : "Retour à la sélection"}
          </button>
        </section>
      )}

      {over && a && b && (
        <section aria-labelledby="duel-result" className="absolute inset-x-3 bottom-6 mx-auto max-h-[calc(100dvh-3rem)] max-w-md overflow-y-auto rounded-2xl bg-void/85 p-5 text-center backdrop-blur">
          <h2 id="duel-result" className="font-display text-3xl">
            {arcadeDone ? "Arcade terminée !" : state?.winner === null ? "Match nul" : `${state?.winner === 0 ? a.name : b.name} gagne le duel`}
          </h2>
          {state?.winner != null && !arcadeDone && (
            <figure className="mt-2">
              <blockquote className="font-display text-lg text-[#ffe0b0]">« {FIGHTERS[(state.winner === 0 ? a : b).id].quote} »</blockquote>
              <figcaption className="text-xs text-silver">{state.winner === 0 ? a.name : b.name}</figcaption>
            </figure>
          )}
          {earned && (
            <dl aria-label="Points du combat" className="mx-auto mt-3 grid max-w-xs grid-cols-[1fr_auto] gap-x-4 text-left text-sm tabular-nums">
              {(
                [
                  ["Manches gagnées", earned.win],
                  ["Bonus de santé", earned.life],
                  ["Bonus de temps", earned.time],
                  ["Parfaits et furies", earned.finish],
                ] as const
              ).map(([label, n]) => (
                <div key={label} className="contents">
                  <dt className="text-silver">{label}</dt>
                  <dd className="text-right">{points(n)}</dd>
                </div>
              ))}
              <div className="contents font-semibold">
                <dt>Score de l’arcade</dt>
                <dd className="text-right text-[#ffe0b0]">{points(arcadeTotal)}</dd>
              </div>
            </dl>
          )}
          {!!state?.results.length && (
            <ol className="mt-2 text-xs text-silver">
              {state.results.map((r, k) => (
                <li key={k}>
                  Manche {k + 1} : {r.winner === null ? "égalité" : `${r.winner === 0 ? a.name : b.name}, ${HOW[r.how].label}`}
                </li>
              ))}
            </ol>
          )}
          <p className="mt-1 text-sm text-silver">
            {arcadeDone
              ? `${a.name} a vaincu les ${arcade.order.length} combattants avec ${arcade.continues ? `${arcade.continues} continu${arcade.continues > 1 ? "s" : ""}` : "aucun continu"}. ${arcadeTotal >= record ? "Nouveau record !" : `Record : ${points(record)} points.`}`
              : arcade
                ? `Combat ${arcade.at + 1} sur ${arcade.order.length} ${arcadeWon ? "remporté" : "à rejouer"} · manches ${a.rounds} – ${b.rounds}`
                : `Manches : ${a.name} ${a.rounds} – ${b.rounds} ${b.name}`}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {arcade ? (
              <>
                {arcadeDone ? (
                  <button type="button" className="btn-primary" autoFocus onClick={start}>
                    Rejouer l’arcade
                  </button>
                ) : arcadeWon ? (
                  <button type="button" className="btn-primary" autoFocus onClick={() => launchArcade(arcade.order, arcade.at + 1, arcadeTotal, arcade.continues)}>
                    Combat suivant : {FIGHTERS[arcade.order[arcade.at + 1]!].name}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn-primary"
                    autoFocus
                    onClick={() => {
                      setLadder({ ...arcade, continues: arcade.continues + 1 });
                      rematch();
                    }}
                  >
                    Continuer
                  </button>
                )}
                <button type="button" className="btn-ghost" onClick={backToSelect}>
                  {arcadeDone ? "Changer de combattant" : "Abandonner l’arcade"}
                </button>
              </>
            ) : (
              <>
                <button type="button" className="btn-primary" autoFocus onClick={online ? online.onRematch : rematch}>
                  Revanche
                </button>
                <button type="button" className="btn-ghost" onClick={online ? online.onLeave : backToSelect}>
                  {online ? "Quitter la salle" : "Changer de combattants"}
                </button>
              </>
            )}
          </div>
        </section>
      )}

      {online && (
        <p role="status" className={`pointer-events-none absolute inset-x-0 top-28 mx-auto w-fit max-w-[90vw] rounded-full bg-void/80 px-4 py-2 text-center text-sm backdrop-blur roomy:top-44 ${online.notice || state?.waiting ? "" : "sr-only"}`}>
          {online.notice ?? (state?.waiting ? "En attente de l’adversaire…" : "")}
        </p>
      )}

      <dialog
        ref={pauseRef}
        aria-labelledby="duel-pause"
        className="m-auto w-[min(92vw,26rem)] rounded-3xl bg-[#241b3d] p-6 text-ivory backdrop:bg-black/60"
        onClose={() => handleRef.current?.setPaused(false)}
      >
        <h2 id="duel-pause" className="font-display text-3xl">
          Pause
        </h2>
        <div className="mt-4 flex flex-col gap-2">
          <button type="button" className="btn-primary" data-autofocus onClick={() => pauseRef.current?.close()}>
            Reprendre
          </button>
          <button type="button" className="btn-ghost" onClick={rematch}>
            {training ? "Replacer les combattants" : "Recommencer le duel"}
          </button>
          {training && (
            <>
              <button
                type="button"
                className="btn-ghost"
                aria-keyshortcuts="R"
                onClick={() => {
                  handleRef.current?.toggleRecording();
                  pauseRef.current?.close();
                }}
              >
                {state?.recorder.mode === "recording" ? "Arrêter l’enregistrement" : "Enregistrer le partenaire (R)"}
              </button>
              <button
                type="button"
                className="btn-ghost"
                aria-keyshortcuts="T"
                disabled={!state?.recorder.seconds}
                onClick={() => {
                  handleRef.current?.togglePlayback();
                  pauseRef.current?.close();
                }}
              >
                {state?.recorder.mode === "playing" ? "Arrêter la lecture" : `Rejouer la séquence (T)${state?.recorder.seconds ? ` · ${seconds(state.recorder.seconds)} s` : ""}`}
              </button>
            </>
          )}
          <button type="button" className="btn-ghost" onClick={backToSelect}>
            Changer de combattants
          </button>
          <Link href="/games/lantern-duel" className="btn-ghost text-center">
            Quitter
          </Link>
        </div>
        <MoveList id={fight.p1} />
      </dialog>
    </main>
  );
}
