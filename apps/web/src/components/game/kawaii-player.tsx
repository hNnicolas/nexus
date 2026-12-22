"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from "react";
import { createGuestSdk } from "@nexus/game-sdk";
import { TREATS, TREAT_GLYPHS, TREAT_NAMES, type KawaiiHandle, type KawaiiResult, type KawaiiState } from "@nexus/kawaii-town";

const BEST_KEY = "nexus:kawaii:best";
const STICK_RADIUS = 48;

const coarse = (cb: () => void) => {
  const mq = matchMedia("(pointer: coarse)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export function KawaiiPlayer() {
  const stageRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<KawaiiHandle | null>(null);
  const pauseRef = useRef<HTMLDialogElement>(null);
  const resumeRef = useRef<HTMLButtonElement>(null);
  const stickRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const runRef = useRef(false);
  const vecRef = useRef({ x: 0, y: 0 });
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [state, setState] = useState<KawaiiState | null>(null);
  const [error, setError] = useState<"webgl" | "assets" | "crash" | null>(null);
  const [result, setResult] = useState<(KawaiiResult & { record: boolean; previous: number | null }) | null>(null);
  const [muted, setMuted] = useState(false);
  const helpId = useId();
  const touchDevice = useSyncExternalStore(coarse, () => matchMedia("(pointer: coarse)").matches, () => false);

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
          onState: (s) => !disposed && setState(s),
          onError: (e) => !disposed && setError(e),
          onResult: (r) => {
            if (disposed) return;
            const raw = localStorage.getItem(BEST_KEY);
            const previous = raw ? Number(raw) : null;
            const record = previous === null || r.score > previous;
            if (record) localStorage.setItem(BEST_KEY, String(r.score));
            setResult({ ...r, record, previous });
          },
        });
        stage.focus();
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

  const openPause = useCallback(() => {
    handleRef.current?.setPaused(true);
    pauseRef.current?.showModal();
    resumeRef.current?.focus();
  }, []);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && handleRef.current && !pauseRef.current?.open) openPause();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [openPause]);

  const restart = () => {
    setResult(null);
    handleRef.current?.restart();
    stageRef.current?.focus();
  };

  const pushTouch = () => handleRef.current?.setTouch(vecRef.current, runRef.current);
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

  const loading = !error && (!state || state.phase === "loading");
  const playing = state && state.phase !== "loading";
  const carriedCount = state ? TREATS.reduce((n, t) => n + state.carried[t], 0) : 0;

  return (
    <main id="contenu" className="fixed inset-0 bg-[#ffe6ef] text-ivory select-none">
      <h1 className="sr-only">Kawaii Town</h1>
      <div
        ref={stageRef}
        tabIndex={0}
        role="application"
        aria-roledescription="jeu d'exploration en 3D"
        aria-label="Ville de Kawaii Town"
        aria-describedby={helpId}
        className="absolute inset-0 focus-visible:outline-none"
        onKeyDown={(e) => {
          if (e.key === "Escape" || e.key === "p" || e.key === "P") {
            e.preventDefault();
            openPause();
          }
        }}
      />

      {playing && (
        <>
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-2 sm:gap-3 sm:p-5">
            <div className="pointer-events-auto flex items-start gap-1.5 sm:gap-2">
              <Link href="/games/kawaii-town" className="whitespace-nowrap rounded-full bg-void/70 px-3 py-2 text-sm backdrop-blur hover:bg-void sm:px-4">
                <span aria-hidden="true">←</span>
                <span className="sr-only sm:not-sr-only"> Quitter</span>
              </Link>
              <dl className="flex gap-3 whitespace-nowrap rounded-2xl bg-void/70 px-3 py-2 backdrop-blur sm:px-4">
                <div>
                  <dt className="text-xs text-silver">Temps</dt>
                  <dd className={`font-display text-xl leading-tight sm:text-2xl ${state.secondsLeft <= 15 ? "text-[#ffb3c7]" : ""}`}>
                    {clock(state.secondsLeft)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-silver">Score</dt>
                  <dd className="font-display text-xl leading-tight sm:text-2xl">{state.score}</dd>
                </div>
              </dl>
            </div>
            <div className="pointer-events-auto flex items-start gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                aria-pressed={muted}
                className="whitespace-nowrap rounded-full bg-void/70 px-3 py-2 text-sm backdrop-blur hover:bg-void sm:px-4"
              >
                <span className="sm:hidden">{muted ? "Muet" : "Son"}</span>
                <span className="hidden sm:inline">{muted ? "Son coupé" : "Son actif"}</span>
              </button>
              <button type="button" onClick={openPause} className="whitespace-nowrap rounded-full bg-void/70 px-3 py-2 text-sm backdrop-blur hover:bg-void sm:px-4">
                Pause
              </button>
            </div>
          </div>

          <section
            aria-labelledby="kawaii-orders"
            className="pointer-events-none absolute inset-x-2 top-[4.5rem] grid grid-cols-3 gap-1.5 sm:inset-x-auto sm:top-5 sm:left-1/2 sm:flex sm:-translate-x-1/2 sm:gap-2"
          >
            <h2 id="kawaii-orders" className="sr-only">
              Commandes des stands
            </h2>
            {state.stalls.map((st) => {
              const ready = st.order ? TREATS.every((t) => state.carried[t] >= st.order![t]) : false;
              const urgent = st.order !== null && st.patience <= 0.25;
              return (
                <article key={st.id} aria-label={st.name} className={`min-w-0 rounded-2xl bg-void/75 p-2 backdrop-blur sm:w-48 sm:p-2.5 ${urgent ? "ring-2 ring-[#ff6b81]" : ""}`}>
                  <p className="flex flex-wrap items-baseline justify-between gap-x-1 text-[11px] sm:text-xs">
                    <span className="truncate font-semibold">{st.name}</span>
                    <span className="text-silver">{st.order ? `${st.secondsLeft} s${urgent ? " · vite !" : ""}` : "en attente"}</span>
                  </p>
                  {st.order ? (
                    <>
                      <ul className="mt-1 flex flex-wrap gap-x-2 text-sm">
                        {TREATS.filter((t) => st.order![t] > 0).map((t) => (
                          <li key={t}>
                            <span aria-hidden="true">{TREAT_GLYPHS[t]}</span> {st.order![t]}
                            <span className="sr-only"> {TREAT_NAMES[t]}</span>
                          </li>
                        ))}
                      </ul>
                      <div
                        role="meter"
                        aria-label={`Patience du ${st.name}`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(st.patience * 100)}
                        className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ivory/20"
                      >
                        <div className={`h-full ${urgent ? "bg-[#ff6b81]" : st.patience <= 0.5 ? "bg-[#ffd166]" : "bg-[#9be564]"}`} style={{ width: `${st.patience * 100}%` }} />
                      </div>
                      {ready && <p className="mt-1 text-[11px] font-semibold sm:text-xs">✓ Prêt</p>}
                    </>
                  ) : (
                    <p className="mt-1 hidden text-xs text-silver sm:block">Nouvelle commande bientôt</p>
                  )}
                </article>
              );
            })}
          </section>

          <div className={`pointer-events-none absolute left-2 rounded-2xl bg-void/75 px-3 py-2 text-sm backdrop-blur sm:left-5 ${touchDevice ? "bottom-44" : "bottom-5"}`}>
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
              <span className="text-silver"> · {state.combo} d&apos;affilée</span>
            </p>
            <p className="text-silver">
              {state.boostSeconds > 0 ? (
                <span className="font-semibold text-ivory">Turbo : {state.boostSeconds} s</span>
              ) : state.vendingReadyIn > 0 ? (
                `Distributeur dans ${state.vendingReadyIn} s`
              ) : (
                "Distributeur prêt"
              )}
            </p>
          </div>

          {state.announcement?.title && (
            <p
              key={state.announcement.id}
              aria-hidden="true"
              className="font-display pointer-events-none absolute inset-x-0 top-1/3 animate-[fade_2.2s_ease-out_forwards] text-center text-5xl text-[#5a2a44] drop-shadow-[0_2px_12px_rgba(255,255,255,0.8)] motion-reduce:animate-none sm:text-6xl"
            >
              {state.announcement.title}
            </p>
          )}
        </>
      )}

      <p className="sr-only" role="status" aria-live="polite">
        {state?.announcement?.message ?? ""}
        {state && state.phase === "playing" && [60, 30, 10].includes(state.secondsLeft) ? ` Plus que ${state.secondsLeft} secondes.` : ""}
      </p>

      {touchDevice && playing && state.phase === "playing" && (
        <div className="absolute inset-x-0 bottom-0 flex items-end justify-between p-4 pb-6">
          <div
            role="presentation"
            className="relative size-32 touch-none rounded-full bg-void/40 backdrop-blur"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              const r = e.currentTarget.getBoundingClientRect();
              stickRef.current = { id: e.pointerId, x: r.left + r.width / 2, y: r.top + r.height / 2 };
              moveStick(e);
            }}
            onPointerMove={moveStick}
            onPointerUp={releaseStick}
            onPointerCancel={releaseStick}
          >
            <span
              aria-hidden="true"
              className="absolute top-1/2 left-1/2 size-14 rounded-full bg-ivory/80"
              style={{ transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }}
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

      {loading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#3a1d2e]">
          <p className="font-display text-4xl">Kawaii Town</p>
          <p role="status" className="text-sm text-silver">
            Les cerisiers fleurissent…
          </p>
        </div>
      )}

      {error && (
        <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-6 bg-void/95 px-6 text-center">
          <p className="font-display text-4xl">Impossible de lancer la partie</p>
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
        <div role="dialog" aria-modal="true" aria-labelledby="kawaii-result" className="absolute inset-0 flex items-center justify-center bg-void/80 p-5 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-3xl border border-line bg-coal p-7">
            <p className="eyebrow">Fin de la journée</p>
            <h2 id="kawaii-result" className="font-display mt-3 text-5xl">
              {result.score} points
            </h2>
            <p className="mt-4 text-silver">
              {result.delivered === 0
                ? "Aucune commande servie cette fois."
                : `${result.delivered} commande${result.delivered > 1 ? "s" : ""} servie${result.delivered > 1 ? "s" : ""}, ${result.missed} perdue${result.missed > 1 ? "s" : ""}.`}{" "}
              {result.record
                ? result.previous === null
                  ? "Premier score enregistré dans ce navigateur."
                  : `Nouveau record (ancien : ${result.previous}).`
                : `Votre record : ${result.previous}.`}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button type="button" className="btn-primary" onClick={restart} autoFocus>
                Rejouer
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
        className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-3xl border border-line bg-coal p-7 text-ivory backdrop:bg-void/70 backdrop:backdrop-blur-sm"
      >
        <h2 id="kawaii-pause" className="font-display text-4xl">
          Pause
        </h2>
        <div id={helpId} className="mt-5 space-y-2 text-sm text-silver">
          <p>
            <strong className="text-ivory">But</strong> : trois stands passent commande (food truck et kakigōri sur la place sud, yatai sur la place nord).
            Ramassez les friandises demandées en passant dessus, puis servez le stand avant que sa patience ne s&apos;épuise. Seules les friandises utiles à une
            commande ouverte sont ramassées, six au maximum. Chaque service à temps augmente le combo (jusqu&apos;à ×3) ; une commande perdue le remet à zéro.
            Servir vite rapporte un pourboire. Le distributeur de boissons, place nord, donne 6 secondes de turbo toutes les 20 secondes. Trois minutes par
            partie.
          </p>
          <p>
            <strong className="text-ivory">Clavier</strong> : flèches, ZQSD ou WASD pour marcher, Maj ou Espace pour courir.
          </p>
          <p>
            <strong className="text-ivory">Manette</strong> : stick gauche pour marcher, A ou gâchette droite pour courir.
          </p>
          <p>
            <strong className="text-ivory">Tactile</strong> : joystick en bas à gauche, bouton Courir à droite.
          </p>
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <button ref={resumeRef} type="button" className="btn-primary" onClick={() => pauseRef.current?.close()}>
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
            Recommencer
          </button>
          <Link href="/games/kawaii-town" className="btn-ghost">
            Quitter
          </Link>
        </div>
      </dialog>
    </main>
  );
}
