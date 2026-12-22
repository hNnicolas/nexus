"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createGuestSdk } from "@nexus/game-sdk";
import {
  CHARACTER_COUNT,
  GOALS,
  STAMP_NAMES,
  TREATS,
  TREAT_GLYPHS,
  TREAT_NAMES,
  type KawaiiHandle,
  type KawaiiResult,
  type KawaiiState,
  type StampId,
} from "@nexus/kawaii-town";

const BEST_KEY = "nexus:kawaii:best";
const CARNET_KEY = "nexus:kawaii:carnet";
const CHARACTER_KEY = "nexus:kawaii:character";
const STICK_RADIUS = 48;
const STAMP_IDS = Object.keys(STAMP_NAMES) as StampId[];
const CHARACTER_NAMES = [
  "Aiko",
  "Hana",
  "Mei",
  "Sakura",
  "Yui",
  "Rin",
  "Haruto",
  "Sota",
  "Ren",
  "Kaito",
  "Yuto",
  "Daichi",
];

const coarse = (cb: () => void) => {
  const mq = matchMedia("(pointer: coarse)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

const yen = (n: number) => `${n.toLocaleString("fr-FR")} ¥`;
/** Personnages débloqués : deux au départ, deux de plus par tampon du carnet. */
const unlockedCount = (stamps: number) =>
  Math.min(CHARACTER_COUNT, 2 + stamps * 2);

function readCarnet(): StampId[] {
  try {
    const raw = JSON.parse(localStorage.getItem(CARNET_KEY) ?? "[]") as unknown;
    return Array.isArray(raw)
      ? raw.filter((s): s is StampId => STAMP_IDS.includes(s as StampId))
      : [];
  } catch {
    return [];
  }
}

function Stars({
  count,
  className = "",
}: {
  count: number;
  className?: string;
}) {
  return (
    <span
      className={className}
      aria-label={`${count} étoile${count > 1 ? "s" : ""} sur 3`}
      role="img"
    >
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          aria-hidden="true"
          className={i < count ? "text-[#ffd166]" : "text-ivory/25"}
        >
          ★
        </span>
      ))}
    </span>
  );
}

export function KawaiiPlayer() {
  const stageRef = useRef<HTMLDivElement>(null);
  const minimapRef = useRef<HTMLCanvasElement>(null);
  const handleRef = useRef<KawaiiHandle | null>(null);
  const pauseRef = useRef<HTMLDialogElement>(null);
  const resumeRef = useRef<HTMLButtonElement>(null);
  const stickRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const runRef = useRef(false);
  const vecRef = useRef({ x: 0, y: 0 });
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [state, setState] = useState<KawaiiState | null>(null);
  const [error, setError] = useState<"webgl" | "assets" | "crash" | null>(null);
  const [result, setResult] = useState<
    | (KawaiiResult & {
        record: boolean;
        previous: number | null;
        newStamps: StampId[];
        unlocked: number;
      })
    | null
  >(null);
  const [muted, setMuted] = useState(false);
  const [carnet, setCarnet] = useState<StampId[]>([]);
  const [best, setBest] = useState<number | null>(null);
  const [character, setCharacter] = useState(0);
  const helpId = useId();
  const touchDevice = useSyncExternalStore(
    coarse,
    () => matchMedia("(pointer: coarse)").matches,
    () => false,
  );

  useEffect(() => {
    const raw = localStorage.getItem(BEST_KEY);
    const saved = Number(localStorage.getItem(CHARACTER_KEY) ?? 0);
    const stamps = readCarnet();
    // Lecture unique du stockage local au montage.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCarnet(stamps);
    setBest(raw ? Number(raw) : null);
    setCharacter(saved < unlockedCount(stamps.length) ? saved : 0);
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    let disposed = false;
    import("@nexus/kawaii-town")
      .then(({ mountKawaii }) => {
        if (disposed) return;
        handleRef.current = mountKawaii(stage, {
          sdk: createGuestSdk(window.localStorage),
          assetBase: "/assets/kawaii-town",
          reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
          minimap: minimapRef.current,
          onState: (s) => !disposed && setState(s),
          onError: (e) => !disposed && setError(e),
          onResult: (r) => {
            if (disposed) return;
            const raw = localStorage.getItem(BEST_KEY);
            const previous = raw ? Number(raw) : null;
            const record = previous === null || r.yen > previous;
            if (record) localStorage.setItem(BEST_KEY, String(r.yen));
            const before = readCarnet();
            const newStamps = r.stamps.filter((s) => !before.includes(s));
            const merged = [...before, ...newStamps];
            localStorage.setItem(CARNET_KEY, JSON.stringify(merged));
            setCarnet(merged);
            setBest(record ? r.yen : previous);
            setResult({
              ...r,
              record,
              previous,
              newStamps,
              unlocked:
                unlockedCount(merged.length) - unlockedCount(before.length),
            });
          },
        });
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
  }, []);

  useEffect(() => handleRef.current?.setMuted(muted), [muted]);

  const phase = state?.phase ?? "loading";

  const openPause = useCallback(() => {
    handleRef.current?.setPaused(true);
    pauseRef.current?.showModal();
    resumeRef.current?.focus();
  }, []);

  useEffect(() => {
    const onVisibility = () => {
      if (
        document.hidden &&
        handleRef.current &&
        phase === "playing" &&
        !pauseRef.current?.open
      )
        openPause();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [openPause, phase]);

  const start = () => {
    localStorage.setItem(CHARACTER_KEY, String(character));
    handleRef.current?.start(character);
    stageRef.current?.focus();
  };

  const restart = () => {
    setResult(null);
    handleRef.current?.restart();
    stageRef.current?.focus();
  };

  const toggleMap = () => handleRef.current?.setMapView(!state?.mapView);

  const pushTouch = () =>
    handleRef.current?.setTouch(vecRef.current, runRef.current);
  const moveStick = (e: ReactPointerEvent) => {
    const s = stickRef.current;
    if (!s || s.id !== e.pointerId) return;
    let dx = e.clientX - s.x;
    let dy = e.clientY - s.y;
    const len = Math.hypot(dx, dy);
    if (len > STICK_RADIUS) {
      dx = (dx / len) * STICK_RADIUS;
      dy = (dy / len) * STICK_RADIUS;
    }
    setKnob({ x: dx, y: dy });
    vecRef.current = { x: dx / STICK_RADIUS, y: -dy / STICK_RADIUS };
    pushTouch();
  };
  const releaseStick = (e: ReactPointerEvent) => {
    if (stickRef.current?.id !== e.pointerId) return;
    stickRef.current = null;
    setKnob({ x: 0, y: 0 });
    vecRef.current = { x: 0, y: 0 };
    pushTouch();
  };
  const onRun = (e: ReactPointerEvent) => {
    e.preventDefault();
    runRef.current = e.type === "pointerdown";
    pushTouch();
  };

  const playing = phase === "playing" || phase === "finished";
  const carriedCount = state
    ? TREATS.reduce((n, t) => n + state.carried[t], 0)
    : 0;
  const unlocked = unlockedCount(carnet.length);
  const top = GOALS[GOALS.length - 1]!;
  const nextGoal = state ? GOALS.find((g) => state.yen < g) : undefined;
  const openStalls = state?.stalls.filter((s) => s.order) ?? [];

  return (
    <main
      id="contenu"
      className="fixed inset-0 bg-[#3a1d2e] text-ivory select-none"
    >
      <h1 className="sr-only">Kawaii Town : le matsuri</h1>
      <div
        ref={stageRef}
        tabIndex={0}
        role="application"
        aria-roledescription="jeu d'exploration en 3D"
        aria-label="Ville de Kawaii Town"
        aria-describedby={helpId}
        className="absolute inset-0 focus-visible:outline-none"
        onKeyDown={(e) => {
          if (phase !== "playing") return;
          if (e.key === "Escape" && state?.mapView) {
            e.preventDefault();
            toggleMap();
          } else if (e.key === "Escape" || e.key === "p" || e.key === "P") {
            e.preventDefault();
            openPause();
          } else if (e.key === "m" || e.key === "M") {
            e.preventDefault();
            toggleMap();
          }
        }}
      />

      <canvas
        ref={minimapRef}
        width={220}
        height={246}
        aria-hidden="true"
        className={`pointer-events-none absolute rounded-2xl border-2 border-void/60 bg-void/40 shadow-lg ${phase === "playing" && !state?.mapView ? "" : "hidden"} ${
          touchDevice ? "top-52 right-2 w-24" : "right-5 bottom-5 w-44"
        }`}
      />

      {playing && state && (
        <>
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-2 sm:gap-3 sm:p-5">
            <div className="pointer-events-auto flex items-start gap-1.5 sm:gap-2">
              <Link
                href="/games/kawaii-town"
                className="whitespace-nowrap rounded-full bg-void/70 px-3 py-2 text-sm backdrop-blur hover:bg-void sm:px-4"
              >
                <span aria-hidden="true">←</span>
                <span className="sr-only sm:not-sr-only"> Quitter</span>
              </Link>
              <div className="rounded-2xl bg-void/75 px-3 py-2 backdrop-blur sm:px-4">
                <p className="flex items-baseline gap-3 whitespace-nowrap">
                  <span className="font-display text-xl leading-tight sm:text-2xl">
                    {state.clock}
                  </span>
                  <span className="font-display text-xl leading-tight sm:text-2xl">
                    {yen(state.yen)}
                  </span>
                  <Stars count={state.stars} className="text-lg" />
                </p>
                <div
                  role="progressbar"
                  aria-label="Recette de la journée"
                  aria-valuemin={0}
                  aria-valuemax={top}
                  aria-valuenow={Math.min(state.yen, top)}
                  aria-valuetext={
                    nextGoal
                      ? `${yen(state.yen)}, prochaine étoile à ${yen(nextGoal)}`
                      : `${yen(state.yen)}, trois étoiles`
                  }
                  className="relative mt-1.5 h-2 w-full min-w-40 rounded-full bg-ivory/20"
                >
                  <div
                    className="h-full rounded-full bg-[#ffd166]"
                    style={{
                      width: `${Math.min(100, (state.yen / top) * 100)}%`,
                    }}
                  />
                  {GOALS.map((g) => (
                    <span
                      key={g}
                      aria-hidden="true"
                      className="absolute top-1/2 h-3 w-0.5 -translate-y-1/2 bg-ivory/70"
                      style={{ left: `${(g / top) * 100}%` }}
                    />
                  ))}
                </div>
                <p className="mt-1 text-[11px] text-silver sm:text-xs">
                  {nextGoal
                    ? `Prochaine étoile : ${yen(nextGoal)}`
                    : "Trois étoiles : bravo !"}
                </p>
              </div>
            </div>
            <div className="pointer-events-auto flex flex-wrap items-start justify-end gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                className="whitespace-nowrap rounded-full bg-void/70 px-3 py-2 text-sm backdrop-blur hover:bg-void sm:px-4"
              >
                <span className="sm:hidden">{muted ? "Muet" : "Son"}</span>
                <span className="hidden sm:inline">
                  {muted ? "Son coupé" : "Son actif"}
                </span>
              </button>
              {phase === "playing" && (
                <>
                  <button
                    type="button"
                    onClick={toggleMap}
                    aria-pressed={state.mapView}
                    className="whitespace-nowrap rounded-full bg-void/70 px-3 py-2 text-sm backdrop-blur hover:bg-void sm:px-4"
                  >
                    Carte
                  </button>
                  <button
                    type="button"
                    onClick={openPause}
                    className="whitespace-nowrap rounded-full bg-void/70 px-3 py-2 text-sm backdrop-blur hover:bg-void sm:px-4"
                  >
                    Pause
                  </button>
                </>
              )}
            </div>
          </div>

          {phase === "playing" && !state.mapView && (
            <>
              <section
                aria-labelledby="kawaii-orders"
                className="pointer-events-none absolute inset-x-2 top-34 grid grid-cols-3 gap-1.5 sm:inset-x-auto sm:top-5 sm:left-1/2 sm:flex sm:-translate-x-1/2 sm:gap-2"
              >
                <h2 id="kawaii-orders" className="sr-only">
                  Commandes en cours
                </h2>
                {openStalls.length === 0 && (
                  <p className="col-span-3 rounded-2xl bg-void/75 p-2 text-center text-xs backdrop-blur">
                    Les stands préparent leurs commandes…
                  </p>
                )}
                {openStalls.map((st) => {
                  const ready = TREATS.every(
                    (t) => state.carried[t] >= st.order![t],
                  );
                  const urgent = st.patience <= 0.25;
                  return (
                    <article
                      key={st.id}
                      aria-label={st.name}
                      className={`min-w-0 rounded-2xl bg-void/80 p-2 backdrop-blur sm:w-52 sm:p-2.5 ${urgent ? "ring-2 ring-[#ff6b81]" : ""}`}
                    >
                      <p className="flex flex-wrap items-baseline justify-between gap-x-1 text-[11px] sm:text-xs">
                        <span className="truncate font-semibold">
                          {st.name}
                        </span>
                        <span className="text-silver">
                          {st.secondsLeft} s{urgent ? " · vite !" : ""}
                        </span>
                      </p>
                      <ul className="mt-1 flex flex-wrap gap-x-2 text-sm">
                        {TREATS.filter((t) => st.order![t] > 0).map((t) => (
                          <li key={t}>
                            <span aria-hidden="true">{TREAT_GLYPHS[t]}</span>{" "}
                            {Math.min(state.carried[t], st.order![t])}/
                            {st.order![t]}
                            <span className="sr-only"> {TREAT_NAMES[t]}</span>
                          </li>
                        ))}
                      </ul>
                      <div
                        role="meter"
                        aria-label={`Patience : ${st.name}`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(st.patience * 100)}
                        className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ivory/20"
                      >
                        <div
                          className={`h-full ${urgent ? "bg-[#ff6b81]" : st.patience <= 0.5 ? "bg-[#ffd166]" : "bg-[#9be564]"}`}
                          style={{ width: `${st.patience * 100}%` }}
                        />
                      </div>
                      <p className="mt-1 truncate text-[11px] text-silver sm:text-xs">
                        {ready && (
                          <span className="font-semibold text-ivory">
                            ✓ Prêt ·{" "}
                          </span>
                        )}
                        {st.distance} m {st.direction}
                      </p>
                    </article>
                  );
                })}
              </section>

              <div
                className={`pointer-events-none absolute left-2 max-w-[62vw] space-y-1.5 sm:left-5 ${touchDevice ? "bottom-44" : "bottom-5"}`}
              >
                {state.rush && (
                  <p className="w-fit rounded-full bg-[#ff7eb6] px-3 py-1 text-sm font-semibold text-[#2a1422]">
                    Rush de midi · gains ×1,5
                  </p>
                )}
                {state.target && (
                  <p className="w-fit rounded-full bg-void/80 px-3 py-1 text-sm backdrop-blur">
                    <span aria-hidden="true">➜ </span>
                    {state.target.label} · {state.target.distance} m{" "}
                    {state.target.direction}
                  </p>
                )}
                <div className="rounded-2xl bg-void/75 px-3 py-2 text-sm backdrop-blur">
                  <p>
                    <span className="text-silver">Sac </span>
                    {carriedCount}/{state.carryMax}{" "}
                    {TREATS.filter((t) => state.carried[t] > 0).map((t) => (
                      <span key={t} className="ml-1">
                        <span aria-hidden="true">{TREAT_GLYPHS[t]}</span>
                        {state.carried[t]}
                        <span className="sr-only"> {TREAT_NAMES[t]}</span>
                      </span>
                    ))}
                  </p>
                  <p>
                    <span className="text-silver">Combo </span>
                    <span className="font-semibold">×{state.multiplier}</span>
                    <span className="text-silver">
                      {" "}
                      · {state.combo} d&apos;affilée
                    </span>
                  </p>
                  <p className="text-silver">
                    {state.boostSeconds > 0 ? (
                      <span className="font-semibold text-ivory">
                        Turbo : {state.boostSeconds} s
                      </span>
                    ) : state.vendingReadyIn > 0 ? (
                      `Distributeurs dans ${state.vendingReadyIn} s`
                    ) : (
                      "Distributeurs prêts"
                    )}
                  </p>
                  <ul aria-label="Tampons du jour" className="mt-1 flex gap-1">
                    {state.stamps.map((s) => (
                      <li
                        key={s.id}
                        title={s.name}
                        className={`grid size-6 place-items-center rounded-full text-xs ${s.taken ? "bg-[#e8414a] text-ivory" : "border border-dashed border-ivory/40 text-ivory/50"}`}
                      >
                        <span aria-hidden="true">印</span>
                        <span className="sr-only">
                          {s.name} : {s.taken ? "tamponné" : "à trouver"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </>
          )}

          {state.mapView && (
            <div className="pointer-events-none absolute inset-x-2 bottom-4 mx-auto w-fit max-w-full rounded-2xl bg-void/85 px-4 py-3 text-sm backdrop-blur">
              <p className="font-semibold">Carte de Kawaii Town</p>
              <p className="mt-1 text-silver">
                Anneaux colorés : stands qui attendent une commande · bornes
                rouges : tampons · anneaux roses : friandises.
              </p>
              <p className="mt-1 text-silver">
                M ou Échap pour revenir, ou le bouton Carte.
              </p>
            </div>
          )}

          {state.announcement?.title && !state.mapView && (
            <p
              key={state.announcement.id}
              aria-hidden="true"
              className="font-display pointer-events-none absolute inset-x-0 top-1/3 animate-[fade_2.2s_ease-out_forwards] text-center text-5xl text-ivory drop-shadow-[0_3px_14px_rgba(42,20,34,0.85)] motion-reduce:animate-none sm:text-6xl"
            >
              {state.announcement.title}
            </p>
          )}
        </>
      )}

      <p className="sr-only" role="status" aria-live="polite">
        {phase === "playing" ? (state?.announcement?.message ?? "") : ""}
      </p>

      {touchDevice && phase === "playing" && !state?.mapView && (
        <div className="absolute inset-x-0 bottom-0 flex items-end justify-between p-4 pb-6">
          <div
            role="presentation"
            className="relative size-32 touch-none rounded-full bg-void/40 backdrop-blur"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              const r = e.currentTarget.getBoundingClientRect();
              stickRef.current = {
                id: e.pointerId,
                x: r.left + r.width / 2,
                y: r.top + r.height / 2,
              };
              moveStick(e);
            }}
            onPointerMove={moveStick}
            onPointerUp={releaseStick}
            onPointerCancel={releaseStick}
          >
            <span
              aria-hidden="true"
              className="absolute top-1/2 left-1/2 size-14 rounded-full bg-ivory/80"
              style={{
                transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))`,
              }}
            />
          </div>
          <button
            type="button"
            aria-label="Courir (maintenir)"
            onPointerDown={onRun}
            onPointerUp={onRun}
            onPointerCancel={onRun}
            onPointerLeave={onRun}
            className="size-20 touch-none rounded-full bg-void/60 font-semibold backdrop-blur active:bg-ivory/30"
          >
            Courir
          </button>
        </div>
      )}

      {!error && (phase === "loading" || phase === "ready") && (
        <div className="absolute inset-0 overflow-y-auto bg-[#3a1d2e]/80 backdrop-blur-sm">
          <div className="mx-auto flex min-h-full max-w-2xl flex-col justify-center gap-5 px-5 py-8">
            <div>
              <p className="eyebrow">Ce soir, c&apos;est le matsuri</p>
              <h2 className="font-display mt-2 text-4xl sm:text-5xl">
                Kawaii Town
              </h2>
              <p className="mt-3 text-silver">
                De 10 h à 19 h, les stands des cinq quartiers (gare, shōtengai,
                sanctuaire, vieille ville, néons) passent commande. Ramassez
                fraises, avocats, ramen et takoyaki dans les rues et servez-les
                avant que leur patience ne s&apos;épuise. Le feu d&apos;artifice
                n&apos;est tiré que si la recette atteint au moins une étoile.
              </p>
            </div>
            <ul
              aria-label="Objectifs de la journée"
              className="grid grid-cols-3 gap-2 text-center text-sm"
            >
              {GOALS.map((g, i) => (
                <li
                  key={g}
                  className="rounded-2xl border border-line bg-coal/70 p-3"
                >
                  <Stars count={i + 1} className="text-lg" />
                  <span className="mt-1 block font-semibold">{yen(g)}</span>
                </li>
              ))}
            </ul>
            <section
              aria-labelledby="carnet-title"
              className="rounded-2xl border border-line bg-coal/70 p-4"
            >
              <h3 id="carnet-title" className="font-semibold">
                Carnet de tampons · {carnet.length}/{STAMP_IDS.length}
              </h3>
              <p className="mt-1 text-sm text-silver">
                Chaque monument tamponné rapporte 300 ¥ et débloque deux
                personnages, pour de bon.
              </p>
              <ul className="mt-3 flex flex-wrap gap-2 text-sm">
                {STAMP_IDS.map((id) => (
                  <li
                    key={id}
                    className={`rounded-full px-3 py-1 ${carnet.includes(id) ? "bg-[#e8414a] text-ivory" : "border border-dashed border-ivory/40 text-silver"}`}
                  >
                    <span aria-hidden="true">印 </span>
                    {STAMP_NAMES[id]}
                    <span className="sr-only">
                      {" "}
                      : {carnet.includes(id) ? "obtenu" : "à trouver"}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
            <fieldset className="rounded-2xl border border-line bg-coal/70 p-4">
              <legend className="px-1 font-semibold">
                Personnage · {unlocked}/{CHARACTER_COUNT} débloqués
              </legend>
              <div className="mt-2 grid grid-cols-4 gap-2 sm:grid-cols-6">
                {CHARACTER_NAMES.map((name, i) => {
                  const locked = i >= unlocked;
                  return (
                    <label
                      key={name}
                      className={`flex flex-col items-center rounded-xl border px-1 py-2 text-xs has-focus-visible:outline-2 has-focus-visible:outline-cyan ${
                        character === i
                          ? "border-[#ff7eb6] bg-[#ff7eb6]/20"
                          : "border-line"
                      } ${locked ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
                    >
                      <input
                        type="radio"
                        name="kawaii-character"
                        className="sr-only"
                        checked={character === i}
                        disabled={locked}
                        onChange={() => setCharacter(i)}
                      />
                      <span aria-hidden="true" className="text-xl">
                        {locked ? "🔒" : i < 6 ? "👧" : "👦"}
                      </span>
                      <span>{name}</span>
                      {locked && (
                        <span className="sr-only">
                          {" "}
                          (verrouillé : tamponnez d&apos;autres monuments)
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            {best !== null && (
              <p className="text-sm text-silver">Votre record : {yen(best)}.</p>
            )}
            {phase === "loading" ? (
              <div>
                <div
                  role="progressbar"
                  aria-label="Chargement de la ville"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round((state?.loaded ?? 0) * 100)}
                  className="h-2 overflow-hidden rounded-full bg-ivory/20"
                >
                  <div
                    className="h-full bg-[#ff7eb6] transition-[width]"
                    style={{ width: `${(state?.loaded ?? 0) * 100}%` }}
                  />
                </div>
                <p className="mt-2 text-sm text-silver">
                  Construction de la ville…{" "}
                  {Math.round((state?.loaded ?? 0) * 100)} %
                </p>
              </div>
            ) : (
              <button
                type="button"
                className="btn-primary self-start"
                onClick={start}
                autoFocus
              >
                Commencer la journée
              </button>
            )}
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="absolute inset-0 flex flex-col items-center justify-center gap-6 bg-void/95 px-6 text-center"
        >
          <p className="font-display text-4xl">
            Impossible de lancer la partie
          </p>
          <p className="max-w-md text-silver">
            {error === "webgl"
              ? "Votre navigateur ou votre appareil ne prend pas en charge WebGL 2, nécessaire pour afficher le jeu en 3D."
              : error === "assets"
                ? "Les modèles 3D de la ville n'ont pas pu être chargés. Vérifiez votre connexion puis rechargez la page."
                : "Le jeu n'a pas pu démarrer."}
          </p>
          <Link href="/games" className="btn-ghost">
            Retour au catalogue
          </Link>
        </div>
      )}

      {result && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="kawaii-result"
          className="absolute inset-x-0 bottom-0 flex justify-center p-4 sm:p-6"
        >
          <div className="w-full max-w-lg rounded-3xl border border-line bg-coal/95 p-6 backdrop-blur">
            <p className="eyebrow">
              19 h ·{" "}
              {result.stars > 0 ? "feu d'artifice !" : "fin de la journée"}
            </p>
            <h2
              id="kawaii-result"
              className="font-display mt-2 flex items-center gap-3 text-4xl"
            >
              {yen(result.yen)}{" "}
              <Stars count={result.stars} className="text-3xl" />
            </h2>
            <p className="mt-3 text-silver">
              {result.delivered} commande{result.delivered > 1 ? "s" : ""}{" "}
              servie{result.delivered > 1 ? "s" : ""}, {result.missed} perdue
              {result.missed > 1 ? "s" : ""}.{" "}
              {result.stars === 0 &&
                "Il manquait un peu pour le feu d'artifice. "}
              {result.record
                ? result.previous === null
                  ? "Premier record enregistré."
                  : `Nouveau record (ancien : ${yen(result.previous)}).`
                : `Votre record : ${yen(result.previous!)}.`}
            </p>
            {result.newStamps.length > 0 && (
              <p className="mt-2 text-sm">
                <span aria-hidden="true">印 </span>Nouveaux tampons :{" "}
                {result.newStamps.map((s) => STAMP_NAMES[s]).join(", ")}.
                {result.unlocked > 0 &&
                  ` ${result.unlocked} personnage${result.unlocked > 1 ? "s" : ""} débloqué${result.unlocked > 1 ? "s" : ""} !`}
              </p>
            )}
            <div className="mt-5 flex flex-wrap gap-3">
              <button
                type="button"
                className="btn-primary"
                onClick={restart}
                autoFocus
              >
                Nouvelle journée
              </button>
              <Link href="/games" className="btn-ghost">
                Autres jeux
              </Link>
            </div>
          </div>
        </div>
      )}

      <dialog
        ref={pauseRef}
        aria-labelledby="kawaii-pause"
        onClose={() => {
          handleRef.current?.setPaused(false);
          stageRef.current?.focus();
        }}
        className="m-auto max-h-[90vh] w-[min(34rem,calc(100%-2rem))] overflow-y-auto rounded-3xl border border-line bg-coal p-7 text-ivory backdrop:bg-void/70 backdrop:backdrop-blur-sm"
      >
        <h2 id="kawaii-pause" className="font-display text-4xl">
          Pause
        </h2>
        <div id={helpId} className="mt-5 space-y-2 text-sm text-silver">
          <p>
            <strong className="text-ivory">But</strong> : de 10 h à 19 h, trois
            stands à la fois passent commande parmi les cinq de la ville.
            Ramassez les friandises demandées en passant dessus, puis servez le
            stand avant que sa patience ne s&apos;épuise. Une, deux ou trois
            étoiles à 2 500, 5 000 et 8 000 ¥ ; le feu d&apos;artifice n&apos;a
            lieu qu&apos;avec une étoile au moins.
          </p>
          <p>
            <strong className="text-ivory">Bonus</strong> : chaque service à
            temps fait monter le combo (jusqu&apos;à ×3), servir vite rapporte
            un pourboire, le rush de midi multiplie les gains par 1,5. Les
            distributeurs donnent 7 secondes de turbo. Les cinq bornes rouges
            des monuments tamponnent votre carnet (300 ¥ chacune, et deux
            personnages débloqués par tampon). La flèche blanche au sol et la
            ligne « ➜ » indiquent la prochaine destination conseillée.
          </p>
          <p>
            <strong className="text-ivory">Clavier</strong> : flèches, ZQSD ou
            WASD pour marcher, Maj ou Espace pour courir, M pour la carte, Échap
            pour la pause.
          </p>
          <p>
            <strong className="text-ivory">Manette</strong> : stick gauche pour
            marcher, A ou gâchette droite pour courir.
          </p>
          <p>
            <strong className="text-ivory">Tactile</strong> : joystick en bas à
            gauche, bouton Courir à droite, bouton Carte en haut.
          </p>
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            ref={resumeRef}
            type="button"
            className="btn-primary"
            onClick={() => pauseRef.current?.close()}
          >
            Reprendre
          </button>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => {
              pauseRef.current?.close();
              restart();
            }}
          >
            Recommencer la journée
          </button>
          <Link href="/games/kawaii-town" className="btn-ghost">
            Quitter
          </Link>
        </div>
      </dialog>
    </main>
  );
}
