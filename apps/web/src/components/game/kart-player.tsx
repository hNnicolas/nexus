"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from "react";
import { createGuestSdk } from "@nexus/game-sdk";
import type { KartError, KartHandle, KartPerf, KartResult, KartState, TouchControls } from "@nexus/kart-universe";
import { TRACKS, getTrack } from "@nexus/kart-universe/tracks";

const NO_TOUCH: TouchControls = { left: false, right: false, gas: false, brake: false, drift: false, item: false };
const ITEM_GLYPHS = { turbo: "⚡", mine: "✸", shield: "◈", drone: "➤" } as const;
const bestKey = (track: string) => `nexus:kart:best:${track}`;

function formatTime(ms: number): string {
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const c = Math.floor((ms % 1000) / 10);
  return `${m}:${String(s).padStart(2, "0")}.${String(c).padStart(2, "0")}`;
}

const coarse = (cb: () => void) => {
  const mq = matchMedia("(pointer: coarse)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

export function KartPlayer() {
  const stageRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<KartHandle | null>(null);
  const pauseRef = useRef<HTMLDialogElement>(null);
  const resumeRef = useRef<HTMLButtonElement>(null);
  const touchRef = useRef<TouchControls>(NO_TOUCH);
  const [state, setState] = useState<KartState | null>(null);
  const [error, setError] = useState<KartError | "crash" | null>(null);
  const [result, setResult] = useState<(KartResult & { record: boolean; previous: number | null }) | null>(null);
  const [muted, setMuted] = useState(false);
  const [showPerf, setShowPerf] = useState(false);
  const [perf, setPerf] = useState<KartPerf | null>(null);
  const helpId = useId();
  const params = useSearchParams();
  const track = getTrack(params.get("circuit")) ?? TRACKS[0]!;
  const autopilot = params.get("pilote") === "auto";
  const touchDevice = useSyncExternalStore(coarse, () => matchMedia("(pointer: coarse)").matches, () => false);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    let disposed = false;
    import("@nexus/kart-universe")
      .then(({ mountKart }) => {
        if (disposed) return;
        handleRef.current = mountKart(stage, {
          sdk: createGuestSdk(window.localStorage),
          assetBase: "/assets/kart-universe",
          reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
          trackId: track.id,
          autopilot,
          onState: (s) => !disposed && setState(s),
          onError: (e) => !disposed && setError(e),
          onResult: (r) => {
            if (disposed || autopilot) return;
            const raw = localStorage.getItem(bestKey(track.id));
            const previous = raw ? Number(raw) : null;
            const record = previous === null || r.raceMs < previous;
            if (record) localStorage.setItem(bestKey(track.id), String(r.raceMs));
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
  }, [track.id, autopilot]);

  useEffect(() => handleRef.current?.setMuted(muted), [muted]);
  useEffect(() => {
    if (!showPerf) return;
    const id = setInterval(() => setPerf(handleRef.current?.perf() ?? null), 500);
    return () => clearInterval(id);
  }, [showPerf]);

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

  const press = (key: keyof TouchControls, down: boolean) => (e: ReactPointerEvent) => {
    e.preventDefault();
    touchRef.current = { ...touchRef.current, [key]: down };
    handleRef.current?.setTouch(touchRef.current);
  };

  const loading = !error && !state;
  const racing = state && state.phase !== "loading";

  return (
    <main id="contenu" className="fixed inset-0 bg-void text-ivory select-none">
      <h1 className="sr-only">Kart Universe : {track.name}</h1>
      <div
        ref={stageRef}
        tabIndex={0}
        role="application"
        aria-roledescription="jeu de course de karts en 3D"
        aria-label="Course de karts"
        aria-describedby={helpId}
        className="absolute inset-0 focus-visible:outline-none"
        onKeyDown={(e) => {
          if (e.key === "Escape" || e.key === "p" || e.key === "P") {
            e.preventDefault();
            openPause();
          }
        }}
      />

      {racing && (
        <>
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-2 sm:gap-3 sm:p-5">
            <div className="pointer-events-auto flex items-start gap-1.5 sm:gap-2">
              <Link href="/games/kart-universe" className="whitespace-nowrap rounded-full bg-void/70 px-3 py-2 text-sm backdrop-blur hover:bg-void sm:px-4">
                <span aria-hidden="true">←</span>
                <span className="sr-only sm:not-sr-only"> Quitter</span>
              </Link>
              <div className="whitespace-nowrap rounded-2xl bg-void/70 px-3 py-2 backdrop-blur sm:px-4">
                <p className="text-xs text-silver">
                  {state.trackName}
                  <span className="hidden sm:inline"> · Course non classée</span>
                </p>
                <p className="font-display text-xl leading-tight sm:text-2xl">
                  {state.place}
                  <sup>{state.place === 1 ? "er" : "e"}</sup>
                  <span className="text-silver"> / {state.karts}</span>
                  <span className="ml-2 text-base sm:ml-3 sm:text-lg">
                    Tour {state.lap}/{state.laps}
                  </span>
                </p>
              </div>
            </div>
            <div className="pointer-events-auto flex items-start gap-1.5 sm:gap-2">
              <p className="hidden rounded-full bg-void/70 px-4 py-2 font-mono text-sm backdrop-blur sm:block">
                {formatTime(state.raceMs)}
                {state.bestLapMs !== null && <span className="text-silver"> · meilleur tour {formatTime(state.bestLapMs)}</span>}
              </p>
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

          <ol aria-label="Classement en direct" className="pointer-events-none absolute top-28 right-3 hidden space-y-1 text-sm sm:right-5 md:block">
            {state.standings.map((d, i) => (
              <li key={d.name} className={`flex items-center gap-2 rounded-full bg-void/60 px-3 py-1 backdrop-blur ${d.player ? "font-semibold" : "text-silver"}`}>
                <span className="w-4 text-right">{i + 1}</span>
                <span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: d.color }} />
                {d.name}
              </li>
            ))}
          </ol>

          <div className={`pointer-events-none absolute left-0 p-3 sm:p-5 ${touchDevice ? "bottom-32" : "bottom-0"}`}>
            <div className="rounded-2xl bg-void/70 px-4 py-2 backdrop-blur">
              <p className="font-display text-4xl leading-none">
                {state.speedKmh}
                <span className="ml-1 text-sm text-silver">km/h</span>
              </p>
              <div className="mt-2 flex items-center gap-2 text-xs text-silver">
                <span>Mini-turbo</span>
                <div role="meter" aria-label="Charge du mini-turbo" aria-valuemin={0} aria-valuemax={2} aria-valuenow={state.driftLevel} className="flex gap-1">
                  {[1, 2].map((l) => (
                    <span key={l} className={`h-2 w-6 rounded-full ${state.driftLevel >= l ? (l === 1 ? "bg-[#ffb347]" : "bg-[#ff5fd2]") : "bg-slate"}`} />
                  ))}
                </div>
                {state.boosting && <span className="font-semibold text-ivory">Turbo</span>}
              </div>
            </div>
          </div>

          <div className="pointer-events-none absolute inset-x-0 top-16 flex justify-center sm:top-5">
            <div
              role="group"
              aria-label="Objet"
              className={`flex min-w-40 items-center gap-3 rounded-2xl px-4 py-2 backdrop-blur ${state.item?.ready ? "bg-void/80 ring-2 ring-cyan" : "bg-void/60"}`}
            >
              <span aria-hidden="true" className={`grid size-10 place-items-center rounded-xl bg-coal text-2xl ${state.item && !state.item.ready ? "animate-pulse motion-reduce:animate-none" : ""}`}>
                {state.item ? (state.item.ready ? ITEM_GLYPHS[state.item.kind] : "?") : "·"}
              </span>
              <span className="text-sm leading-tight">
                <span className="block font-semibold">{state.item ? (state.item.ready ? state.item.name : "Tirage…") : "Aucun objet"}</span>
                <span className="block text-xs text-silver">
                  {state.spinning ? "Tête-à-queue !" : state.shielded ? "Bouclier actif" : state.item?.ready ? (touchDevice ? "Bouton Objet" : "E pour utiliser") : "Passez dans une boîte"}
                </span>
              </span>
            </div>
          </div>

          {state.countdown > 0 && (
            <p aria-hidden="true" className="font-display pointer-events-none absolute inset-x-0 top-1/3 text-center text-8xl drop-shadow-[0_4px_24px_rgba(0,0,0,0.6)]">
              {state.countdown}
            </p>
          )}
          {state.countdown === 0 && state.announcement?.title && (
            <p
              key={state.announcement.id}
              aria-hidden="true"
              className="font-display pointer-events-none absolute inset-x-0 top-1/3 animate-[fade_2.2s_ease-out_forwards] text-center text-6xl drop-shadow-[0_4px_24px_rgba(0,0,0,0.6)] motion-reduce:animate-none sm:text-7xl"
            >
              {state.announcement.title}
            </p>
          )}
          {state.wrongWay && (
            <p className="pointer-events-none absolute inset-x-0 top-1/2 mx-auto w-fit rounded-full bg-[#b3261e] px-5 py-2 font-semibold">
              ⟲ Mauvais sens
            </p>
          )}
        </>
      )}

      <p className="sr-only" role="status" aria-live="polite">
        {state?.phase === "countdown" ? `Départ dans ${state.countdown}` : (state?.announcement?.message ?? "")}
        {state?.wrongWay ? " Mauvais sens." : ""}
      </p>

      {touchDevice && racing && state.phase !== "finished" && (
        <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-3 pb-5">
          <div className="flex gap-2">
            {(
              [
                ["left", "◀", "Gauche"],
                ["right", "▶", "Droite"],
              ] as const
            ).map(([key, glyph, label]) => (
              <button
                key={key}
                type="button"
                aria-label={label}
                onPointerDown={press(key, true)}
                onPointerUp={press(key, false)}
                onPointerCancel={press(key, false)}
                onPointerLeave={press(key, false)}
                className="size-16 touch-none rounded-full bg-void/60 text-2xl backdrop-blur active:bg-ivory/30 sm:size-20 sm:text-3xl"
              >
                {glyph}
              </button>
            ))}
          </div>
          <div className="grid grid-flow-col grid-rows-2 items-end gap-2">
            {(
              [
                ["item", "Objet", "size-14 text-sm"],
                ["drift", "Drift", "size-14 text-sm"],
                ["brake", "Frein", "row-span-2 size-14 self-center text-sm"],
                ["gas", "Gaz", "row-span-2 size-20 self-center text-lg font-semibold sm:size-24"],
              ] as const
            ).map(([key, label, size]) => (
              <button
                key={key}
                type="button"
                onPointerDown={press(key, true)}
                onPointerUp={press(key, false)}
                onPointerCancel={press(key, false)}
                onPointerLeave={press(key, false)}
                className={`${size} touch-none rounded-full bg-void/60 backdrop-blur active:bg-ivory/30`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {loading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-void">
          <p className="font-display text-4xl">{track.name}</p>
          <p role="status" className="text-sm text-silver">
            Préparation de la course…
          </p>
        </div>
      )}

      {error && (
        <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-6 bg-void/95 px-6 text-center">
          <p className="font-display text-4xl">Impossible de lancer la course</p>
          <p className="max-w-md text-silver">
            {error === "webgl"
              ? "Votre navigateur ou votre appareil ne prend pas en charge WebGL 2, nécessaire pour afficher le jeu en 3D."
              : "Le jeu n'a pas pu démarrer."}
          </p>
          <Link href="/games" className="btn-ghost">
            Retour au catalogue
          </Link>
        </div>
      )}

      {result && (
        <div role="dialog" aria-modal="true" aria-labelledby="kart-result" className="absolute inset-0 flex items-center justify-center bg-void/80 p-5 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-3xl border border-line bg-coal p-7">
            <p className="eyebrow">Course terminée</p>
            <h2 id="kart-result" className="font-display mt-3 text-5xl">
              {result.place}
              <sup>{result.place === 1 ? "er" : "e"}</sup> sur {result.karts}
            </h2>
            <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl border border-line p-3">
                <dt className="text-silver">Temps total</dt>
                <dd className="mt-1 font-mono text-lg">{formatTime(result.raceMs)}</dd>
              </div>
              <div className="rounded-xl border border-line p-3">
                <dt className="text-silver">Meilleur tour</dt>
                <dd className="mt-1 font-mono text-lg">{formatTime(result.bestLapMs)}</dd>
              </div>
            </dl>
            <p className="mt-4 text-sm text-silver">
              {result.record
                ? result.previous === null
                  ? "Premier temps enregistré sur ce circuit, dans ce navigateur."
                  : `Nouveau record personnel (ancien : ${formatTime(result.previous)}).`
                : `Votre record : ${formatTime(result.previous!)}.`}{" "}
              Course non classée.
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
        aria-labelledby="kart-pause"
        onClose={() => {
          handleRef.current?.setPaused(false);
          stageRef.current?.focus();
        }}
        className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-3xl border border-line bg-coal p-7 text-ivory backdrop:bg-void/70 backdrop:backdrop-blur-sm"
      >
        <h2 id="kart-pause" className="font-display text-4xl">
          Pause
        </h2>
        <div id={helpId} className="mt-5 space-y-2 text-sm text-silver">
          <p>
            <strong className="text-ivory">Clavier</strong> : ↑ ou W pour accélérer, ↓ ou S pour freiner et reculer, ← → ou A D pour tourner. Maintenez Espace en
            tournant pour drifter : plus le drift dure, plus le mini-turbo est puissant au relâchement. E, X ou Entrée pour utiliser l&apos;objet.
          </p>
          <p>
            <strong className="text-ivory">Manette</strong> : stick gauche pour tourner, gâchette droite ou A pour accélérer, gâchette gauche ou B pour freiner, RB
            pour drifter, LB ou Y pour l&apos;objet.
          </p>
          <p>
            <strong className="text-ivory">Objets</strong> : passez dans une boîte holographique pour en tirer un. Propulseur ionique : turbo. Mine gravitique :
            posée derrière vous, elle fait partir en tête-à-queue. Bouclier plasma : arrête une attaque pendant 6 secondes. Drone traqueur : poursuit le kart
            devant vous.
          </p>
          <p>
            <strong className="text-ivory">Tactile</strong> : boutons à l&apos;écran. Les tapis fléchés donnent un turbo ; l&apos;herbe ralentit.
          </p>
        </div>
        <label className="mt-5 flex items-center gap-2 text-sm text-silver">
          <input type="checkbox" checked={showPerf} onChange={(e) => setShowPerf(e.target.checked)} className="size-4 accent-cyan" />
          Afficher les performances
        </label>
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
            Recommencer la course
          </button>
          <Link href="/games/kart-universe" className="btn-ghost">
            Quitter
          </Link>
        </div>
      </dialog>

      {showPerf && perf && (
        <dl className="absolute bottom-28 left-3 grid grid-cols-2 gap-x-3 rounded-xl bg-void/80 px-3 py-2 font-mono text-[11px] text-silver">
          <dt>FPS</dt>
          <dd className="text-ivory">{perf.fps}</dd>
          <dt>Draw calls</dt>
          <dd className="text-ivory">{perf.drawCalls}</dd>
          <dt>Triangles</dt>
          <dd className="text-ivory">{perf.triangles.toLocaleString("fr-FR")}</dd>
          <dt>Pixel ratio</dt>
          <dd className="text-ivory">{perf.pixelRatio}</dd>
          <dt>Bloom</dt>
          <dd className="text-ivory">{perf.bloom ? "actif" : "coupé"}</dd>
        </dl>
      )}
    </main>
  );
}
