"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
} from "react";
import { createGuestSdk, createOnlineSdk } from "@nexus/game-sdk";
import type { RunStatus } from "@nexus/shared-types";
import type {
  MiniGolfError,
  MiniGolfHandle,
  MiniGolfResult,
  MiniGolfState,
  OnlineOptions,
  PerfSample,
  PlayerStanding,
} from "@nexus/mini-golf-world";
import { formatToPar, totals } from "@nexus/mini-golf-world";
import { COURSES, getCourse } from "@nexus/mini-golf-world/courses";
import { useAuth } from "@/components/auth/auth-provider";
import { LOCAL_PLAYERS_KEY } from "@/components/game/local-match-form";
import { API_BASE } from "@/lib/api";

const ERRORS: Record<MiniGolfError | "crash", string> = {
  webgl:
    "Votre navigateur ou votre appareil ne prend pas en charge WebGL 2, nécessaire pour afficher le jeu en 3D.",
  assets:
    "Certains éléments du jeu n'ont pas pu être chargés. Vérifiez votre connexion puis réessayez.",
  crash: "Le jeu n'a pas pu démarrer.",
};

const STATUS_NOTES: Record<RunStatus, string> = {
  verified:
    "Partie rejouée et validée par le serveur : elle compte pour le classement.",
  local:
    "Mode invité : record et XP sont enregistrés dans ce navigateur uniquement et ne comptent pas pour le classement.",
  rejected:
    "Cette partie n'a pas pu être validée par le serveur : elle ne compte pas pour le classement.",
  unavailable:
    "Le serveur de classement est injoignable : cette partie n'a pas été enregistrée.",
};

function readLocalPlayers(): string[] {
  try {
    const raw: unknown = JSON.parse(
      sessionStorage.getItem(LOCAL_PLAYERS_KEY) ?? "null",
    );
    if (
      Array.isArray(raw) &&
      raw.length >= 2 &&
      raw.every((n) => typeof n === "string")
    )
      return raw.slice(0, 4);
  } catch {
    // Valeur corrompue : on retombe sur les noms par défaut.
  }
  return ["Joueur 1", "Joueur 2"];
}

/** Partie en ligne : fournie par la salle, stable pendant toute la partie. */
export interface RoomSession extends OnlineOptions {
  courseId: string;
  players: string[];
}

export function MiniGolfPlayer({ room }: { room?: RoomSession } = {}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<MiniGolfHandle | null>(null);
  const pauseDialogRef = useRef<HTMLDialogElement>(null);
  const resumeRef = useRef<HTMLButtonElement>(null);
  const [state, setState] = useState<MiniGolfState | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<MiniGolfError | "crash" | null>(null);
  const [result, setResult] = useState<MiniGolfResult | null>(null);
  const [standings, setStandings] = useState<PlayerStanding[] | null>(null);
  const [muted, setMuted] = useState(false);
  const [showPerf, setShowPerf] = useState(false);
  const [perf, setPerf] = useState<PerfSample | null>(null);
  const [attempt, setAttempt] = useState(0);
  const helpId = useId();
  const params = useSearchParams();
  const course =
    getCourse(room?.courseId ?? params.get("parcours")) ?? COURSES[0]!;
  const local = !room && params.get("mode") === "local";
  const { state: auth, setProfile } = useAuth();
  const authReady = auth.status !== "loading";
  const profile = auth.status === "authenticated" ? auth.profile : null;
  const online = profile !== null;
  // Lu au montage seulement : un gain d'XP en fin de partie ne doit pas relancer le jeu.
  const createSdk = useEffectEvent((isDisposed: () => boolean) =>
    profile
      ? createOnlineSdk({
          profile,
          apiBase: API_BASE,
          onProfile: (p) => !isDisposed() && setProfile(p),
        })
      : createGuestSdk(window.localStorage),
  );

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !authReady) return;
    let disposed = false;
    const sdk = createSdk(() => disposed);
    setError(null);
    setProgress(0);
    setState(null);
    setResult(null);
    setStandings(null);

    import("@nexus/mini-golf-world")
      .then(({ mountMiniGolf }) =>
        mountMiniGolf(stage, {
          sdk,
          assetBase: "/assets/mini-golf-world",
          reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
          courseId: course.id,
          ...(local ? { players: readLocalPlayers() } : {}),
          ...(room
            ? {
                players: room.players,
                online: {
                  seat: room.seat,
                  onEntry: room.onEntry,
                  send: room.send,
                },
              }
            : {}),
          onState: (s) => !disposed && setState(s),
          onProgress: (p) => !disposed && setProgress(p),
          onError: (e) => !disposed && setError(e),
          onResult: (r) => !disposed && setResult(r),
          onMatchResult: (s) => !disposed && setStandings(s),
        }),
      )
      .then((handle) => {
        if (disposed) return handle?.dispose();
        handleRef.current = handle;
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
  }, [attempt, authReady, online, course.id, local, room]);

  const openPause = useCallback(() => {
    handleRef.current?.setPaused(true);
    pauseDialogRef.current?.showModal();
    // showModal cible le premier élément focalisable : on place le focus sur l'action principale.
    resumeRef.current?.focus();
  }, []);
  const closePause = useCallback(() => {
    pauseDialogRef.current?.close();
  }, []);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && handleRef.current && !pauseDialogRef.current?.open)
        openPause();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [openPause]);

  useEffect(() => {
    if (!showPerf) return;
    const id = setInterval(
      () => setPerf(handleRef.current?.perf() ?? null),
      500,
    );
    return () => clearInterval(id);
  }, [showPerf]);

  useEffect(() => handleRef.current?.setMuted(muted), [muted]);

  const restart = () => {
    setResult(null);
    setStandings(null);
    handleRef.current?.restart();
    stageRef.current?.focus();
  };

  const loading = !error && (!state || state.phase === "loading");
  const validating =
    !error && !result && !standings && state?.phase === "finished";
  const player =
    state && state.players.length > 1
      ? state.players[state.currentPlayer]
      : null;
  const t = state ? totals(state.scorecard) : null;

  return (
    <main id="contenu" className="fixed inset-0 bg-void text-ivory">
      <h1 className="sr-only">Mini Golf World : {course.name}</h1>

      <div
        ref={stageRef}
        tabIndex={0}
        role="application"
        aria-roledescription="jeu de mini-golf en 3D"
        aria-label="Parcours de mini-golf"
        aria-describedby={helpId}
        className="absolute inset-0 focus-visible:outline-none"
        onKeyDown={(e) => {
          if (e.key === "Escape" || e.key === "p" || e.key === "P") {
            e.preventDefault();
            openPause();
          }
        }}
      />

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3 sm:p-5">
        <div className="pointer-events-auto flex items-center gap-2">
          <Link
            href="/games/mini-golf-world"
            className="rounded-full bg-void/70 px-4 py-2 text-sm backdrop-blur hover:bg-void"
          >
            ← Quitter
          </Link>
          {state && state.phase !== "loading" && (
            <div className="rounded-2xl bg-void/70 px-4 py-2 backdrop-blur">
              <p className="text-xs text-silver">
                Trou {state.holeIndex + 1}/{state.holeCount} · Par {state.par}
              </p>
              <p className="font-display text-xl leading-tight">
                {state.holeName}
              </p>
              <p
                className={`text-xs ${online && !local && !room ? "text-cyan" : "text-silver"}`}
              >
                {room
                  ? "Partie en ligne · non classée"
                  : local
                    ? "Partie locale · non classée"
                    : online
                      ? "Partie classée"
                      : "Mode invité · non classé"}
              </p>
            </div>
          )}
        </div>
        <div className="pointer-events-auto flex items-center gap-2">
          {state && state.phase !== "loading" && (
            <p className="rounded-full bg-void/70 px-4 py-2 text-sm backdrop-blur">
              {player && (
                <>
                  <span
                    aria-hidden="true"
                    className="mr-1.5 inline-block size-2.5 rounded-full align-middle"
                    style={{ background: player.color }}
                  />
                  <strong className="font-semibold">
                    {player.name}
                    {state.localSeat === state.currentPlayer && " (vous)"}
                  </strong>{" "}
                  ·{" "}
                </>
              )}
              Coups : <strong className="font-semibold">{state.strokes}</strong>
              {t && (
                <span className="text-silver">
                  {" "}
                  · Total {t.strokes > 0 ? formatToPar(t.toPar) : "—"}
                </span>
              )}
            </p>
          )}
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-pressed={muted}
            className="rounded-full bg-void/70 px-4 py-2 text-sm backdrop-blur hover:bg-void"
          >
            {muted ? "Son coupé" : "Son actif"}
          </button>
          <button
            type="button"
            onClick={openPause}
            className="rounded-full bg-void/70 px-4 py-2 text-sm backdrop-blur hover:bg-void"
          >
            Pause
          </button>
        </div>
      </div>

      {state?.phase === "aiming" &&
        state.localSeat !== null &&
        state.localSeat !== state.currentPlayer && (
          <p className="pointer-events-none absolute inset-x-0 bottom-0 mx-auto mb-5 w-fit rounded-full bg-void/70 px-4 py-2 text-sm backdrop-blur">
            {player?.name} vise…
          </p>
        )}

      {state?.phase === "aiming" &&
        (state.localSeat === null ||
          state.localSeat === state.currentPlayer) && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 p-5">
            <div
              role="meter"
              aria-label="Puissance du tir"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(state.power * 100)}
              className="h-2.5 w-64 max-w-[80vw] overflow-hidden rounded-full bg-void/70 backdrop-blur"
            >
              <div
                className="h-full rounded-full bg-linear-to-r from-cyan via-violet to-[#ff7a59]"
                style={{ width: `${state.power * 100}%` }}
              />
            </div>
            <p className="rounded-full bg-void/70 px-4 py-1.5 text-xs text-silver backdrop-blur">
              Glisser ↔ viser · tirer vers le bas puis relâcher · <kbd>V</kbd>{" "}
              vue du trou · <kbd>Échap</kbd> pause
            </p>
          </div>
        )}

      <p className="sr-only" role="status" aria-live="polite">
        {state?.event?.message ?? ""}
      </p>
      {state?.event && state.event.kind !== "stopped" && (
        <p
          key={state.event.id}
          aria-hidden="true"
          className="font-display pointer-events-none absolute inset-x-0 top-1/3 text-center text-5xl drop-shadow-[0_4px_24px_rgba(0,0,0,0.6)] sm:text-7xl"
        >
          {state.event.title}
        </p>
      )}

      {loading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 bg-void">
          <p className="font-display text-4xl">{course.name}</p>
          <div
            role="progressbar"
            aria-label="Chargement du parcours"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
            className="h-1 w-64 overflow-hidden rounded-full bg-slate"
          >
            <div
              className="h-full bg-cyan transition-[width]"
              style={{ width: `${progress * 100}%` }}
            />
          </div>
          <p className="text-sm text-silver">
            Chargement du parcours… {Math.round(progress * 100)} %
          </p>
        </div>
      )}

      {validating && (
        <div className="absolute inset-0 flex items-center justify-center bg-void/60 backdrop-blur-sm">
          <p role="status" className="rounded-full bg-coal px-5 py-3 text-sm">
            {online
              ? "Validation de la partie par le serveur…"
              : "Enregistrement du score…"}
          </p>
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
          <p className="max-w-md text-silver">{ERRORS[error]}</p>
          <div className="flex gap-3">
            {error !== "webgl" && (
              <button
                type="button"
                className="btn-primary"
                onClick={() => setAttempt((a) => a + 1)}
              >
                Réessayer
              </button>
            )}
            <Link href="/games" className="btn-ghost">
              Retour au catalogue
            </Link>
          </div>
        </div>
      )}

      {result && state && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="result-title"
          className="absolute inset-0 flex items-center justify-center bg-void/80 p-5 backdrop-blur-sm"
        >
          <div className="w-full max-w-lg rounded-3xl border border-line bg-coal p-7">
            <p className="eyebrow">Parcours terminé</p>
            <h2 id="result-title" className="font-display mt-3 text-5xl">
              {result.strokes} coups{" "}
              <span className="text-silver">({formatToPar(result.toPar)})</span>
            </h2>
            {(result.status === "verified" || result.status === "local") && (
              <p className="mt-3 text-silver">
                {result.personalBest
                  ? "Nouveau record personnel !"
                  : result.bestScore !== null &&
                    `Votre record : ${result.bestScore} coups.`}{" "}
                +{result.xpGained} XP · niveau {result.level}.
              </p>
            )}
            <Scorecard state={state} />
            <p
              className={`mt-4 text-xs ${result.status === "rejected" || result.status === "unavailable" ? "text-[#ff8a7a]" : "text-silver"}`}
            >
              {STATUS_NOTES[result.status]}{" "}
              {result.status === "local" && (
                <Link
                  href={`/register?next=${encodeURIComponent(`/games/mini-golf-world/play?parcours=${course.id}`)}`}
                  className="text-ivory underline underline-offset-4"
                >
                  Créer un compte
                </Link>
              )}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                className="btn-primary"
                onClick={restart}
                autoFocus
              >
                Rejouer
              </button>
              <Link href="/games" className="btn-ghost">
                Autres jeux
              </Link>
            </div>
          </div>
        </div>
      )}

      {standings && state && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="match-title"
          className="absolute inset-0 flex items-center justify-center overflow-y-auto bg-void/80 p-5 backdrop-blur-sm"
        >
          <div className="w-full max-w-lg rounded-3xl border border-line bg-coal p-7">
            <p className="eyebrow">Partie terminée</p>
            <h2 id="match-title" className="font-display mt-3 text-5xl">
              {standings.filter((s) => s.rank === 1).length > 1
                ? "Égalité !"
                : `${standings[0]!.name} gagne !`}
            </h2>
            <ol className="mt-5 space-y-2">
              {standings.map((s) => (
                <li
                  key={s.name + s.rank}
                  className="flex items-center gap-3 rounded-xl border border-line px-4 py-2"
                >
                  <span className="w-8 text-silver">
                    {s.rank}
                    <sup>{s.rank === 1 ? "er" : "e"}</sup>
                  </span>
                  <span
                    aria-hidden="true"
                    className="size-2.5 rounded-full"
                    style={{ background: s.color }}
                  />
                  <span className="flex-1 font-medium">{s.name}</span>
                  <span>
                    {s.strokes} coups{" "}
                    <span className="text-silver">
                      ({formatToPar(s.toPar)})
                    </span>
                  </span>
                </li>
              ))}
            </ol>
            <Scorecard state={state} />
            <p className="mt-4 text-xs text-silver">
              {room ? "Partie en ligne" : "Partie locale"} : elle ne compte pas
              pour le classement.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              {room ? (
                <Link
                  href="/games/mini-golf-world/en-ligne"
                  className="btn-primary"
                  autoFocus
                >
                  Nouvelle salle
                </Link>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={restart}
                    autoFocus
                  >
                    Rejouer
                  </button>
                  <Link
                    href="/games/mini-golf-world#a-plusieurs"
                    className="btn-ghost"
                  >
                    Changer les joueurs
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <dialog
        ref={pauseDialogRef}
        aria-labelledby="pause-title"
        onClose={() => {
          handleRef.current?.setPaused(false);
          stageRef.current?.focus();
        }}
        className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-3xl border border-line bg-coal p-7 text-ivory backdrop:bg-void/70 backdrop:backdrop-blur-sm"
      >
        <h2 id="pause-title" className="font-display text-4xl">
          Pause
        </h2>
        {room && (
          <p className="mt-3 text-sm text-silver">
            Partie en ligne : les coups des autres joueurs continuent
            d&apos;arriver, et ils vous attendent quand c&apos;est votre tour.
          </p>
        )}
        <div id={helpId} className="mt-5 space-y-2 text-sm text-silver">
          <p>
            <strong className="text-ivory">Souris ou tactile</strong> : glissez
            horizontalement pour viser, tirez vers le bas pour doser la
            puissance, relâchez pour tirer.
          </p>
          <p>
            <strong className="text-ivory">Clavier</strong> : ← → pour viser
            (Maj pour affiner), maintenez Espace pour charger puis relâchez. Ou
            ↑ ↓ pour régler la puissance et Entrée pour tirer.
          </p>
          <p>
            <strong className="text-ivory">Manette</strong> : stick gauche pour
            viser, gâchette droite pour la puissance, A pour tirer, Y pour la
            vue du trou.
          </p>
          <p>
            <kbd className="text-ivory">V</kbd> affiche tout le trou. Une sortie
            de piste coûte un coup de pénalité.
          </p>
        </div>
        {state && <Scorecard state={state} />}
        <label className="mt-5 flex items-center gap-2 text-sm text-silver">
          <input
            type="checkbox"
            checked={showPerf}
            onChange={(e) => setShowPerf(e.target.checked)}
            className="size-4 accent-cyan"
          />
          Afficher les performances
        </label>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            ref={resumeRef}
            type="button"
            className="btn-primary"
            onClick={closePause}
          >
            Reprendre
          </button>
          {!room && (
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                closePause();
                restart();
              }}
            >
              Recommencer le parcours
            </button>
          )}
          <Link href="/games/mini-golf-world" className="btn-ghost">
            Quitter
          </Link>
        </div>
      </dialog>

      {showPerf && perf && (
        <dl className="absolute bottom-3 left-3 grid grid-cols-2 gap-x-3 rounded-xl bg-void/80 px-3 py-2 font-mono text-[11px] text-silver">
          <dt>FPS</dt>
          <dd className="text-ivory">{perf.fps}</dd>
          <dt>Frame</dt>
          <dd className="text-ivory">{perf.frameMs} ms</dd>
          <dt>Draw calls</dt>
          <dd className="text-ivory">{perf.drawCalls}</dd>
          <dt>Triangles</dt>
          <dd className="text-ivory">
            {perf.triangles.toLocaleString("fr-FR")}
          </dd>
          <dt>Pixel ratio</dt>
          <dd className="text-ivory">{perf.pixelRatio}</dd>
        </dl>
      )}
    </main>
  );
}

function Scorecard({ state }: { state: MiniGolfState }) {
  const t = totals(state.scorecard);
  const rows =
    state.players.length > 1
      ? state.players.map((p) => ({ label: p.name, card: p.scorecard }))
      : [{ label: "Coups", card: state.scorecard }];
  return (
    <table className="mt-6 w-full text-sm">
      <caption className="sr-only">Carte de score</caption>
      <thead>
        <tr className="text-silver">
          <th scope="col" className="py-1 text-left font-normal">
            Trou
          </th>
          {state.scorecard.map((_, i) => (
            <th key={i} scope="col" className="py-1 font-normal">
              {i + 1}
            </th>
          ))}
          <th scope="col" className="py-1 font-normal">
            Total
          </th>
        </tr>
      </thead>
      <tbody>
        <tr className="border-t border-line">
          <th scope="row" className="py-1.5 text-left font-normal text-silver">
            Par
          </th>
          {state.scorecard.map((h, i) => (
            <td key={i} className="text-center">
              {h.par}
            </td>
          ))}
          <td className="text-center">
            {state.scorecard.reduce((s, h) => s + h.par, 0)}
          </td>
        </tr>
        {rows.map((r, k) => {
          const total = k === 0 && rows.length === 1 ? t : totals(r.card);
          return (
            <tr key={k} className="border-t border-line">
              <th
                scope="row"
                className="max-w-28 truncate py-1.5 text-left font-normal text-silver"
              >
                {r.label}
              </th>
              {r.card.map((h, i) => (
                <td key={i} className="text-center font-medium">
                  {h.strokes ?? "—"}
                </td>
              ))}
              <td className="text-center font-medium">
                {total.strokes || "—"}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
