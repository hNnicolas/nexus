"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { encode } from "uqr";
import { createGuestSdk } from "@nexus/game-sdk";
import type { MiniGolfError, MiniGolfHandle, MiniGolfState, PlayerStanding } from "@nexus/mini-golf-world";
import { COURSES, coursePar, getCourse } from "@nexus/mini-golf-world/courses";
import { PLAYER_COLORS, formatToPar, totals } from "@nexus/mini-golf-world/rules";
import { ROOM_MAX_PLAYERS, type RoomErrorCode, type RoomInfo, type SalonStatus } from "@nexus/shared-types";
import { REALTIME_URL, RoomClient, createRoom, tokenKey, type RoomSnapshot } from "@/lib/realtime";
import { SEAT_NAMES } from "@/components/game/salon-seats";


const ERRORS: Record<RoomErrorCode | "network", string> = {
  "not-found": "Ce salon n'existe plus.",
  full: "Le salon est complet.",
  started: "La partie a déjà commencé.",
  invalid: "Le serveur a refusé une action.",
  "not-host": "Seul l'écran peut faire cela.",
  "too-few": "Il faut au moins un joueur pour lancer la partie.",
  limit: "Le salon a atteint sa limite de coups.",
  network: "La connexion au serveur de jeu a été perdue.",
};

const INITIAL: RoomSnapshot = { status: "connecting", seat: null, room: null, error: null, salon: null };

export function GolfSalon() {
  const router = useRouter();
  const pathname = usePathname();
  const code = useSearchParams().get("salle")?.toUpperCase() ?? null;
  const [client, setClient] = useState<RoomClient | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!REALTIME_URL) return;
    let cancelled = false;
    let opened: RoomClient | null = null;
    const open = (c: string) => {
      opened = new RoomClient(c, "Écran", true);
      setClient(opened);
    };
    // Après un rechargement, l'écran reprend sa place grâce au jeton gardé pour ce salon.
    if (code && sessionStorage.getItem(tokenKey(code))) open(code);
    else
      createRoom(COURSES[0]!.id, true)
        .then((c) => {
          if (cancelled) return;
          open(c);
          router.replace(`${pathname}?salle=${c}`);
        })
        .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      opened?.close();
    };
    // Le code de l'URL n'est lu qu'à l'ouverture : le remplacer ne doit pas recréer le salon.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  const restart = () => {
    client?.close();
    setClient(null);
    setFailed(false);
    router.replace(pathname);
    setAttempt((a) => a + 1);
  };

  if (!REALTIME_URL)
    return (
      <Frame>
        <p className="mt-6 max-w-xl text-silver">Le mode salon a besoin du serveur de jeu en ligne, qui n&apos;est pas activé sur ce site.</p>
      </Frame>
    );
  if (failed)
    return (
      <Frame>
        <p role="alert" className="mt-6 text-lg">
          Impossible d&apos;ouvrir un salon pour le moment.
        </p>
        <button type="button" className="btn-primary mt-6" onClick={restart}>
          Réessayer
        </button>
      </Frame>
    );
  if (!client)
    return (
      <Frame>
        <p role="status" className="mt-6 text-silver">
          Ouverture du salon…
        </p>
      </Frame>
    );
  return <SalonRoom key={client.code} client={client} onRestart={restart} />;
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <main id="contenu" className="salon-bg min-h-dvh px-5 py-10 text-ivory sm:px-10">
      <p className="eyebrow">Mini Golf World</p>
      <h1 className="font-display mt-2 text-5xl sm:text-6xl">Mode salon</h1>
      {children}
    </main>
  );
}

function SalonRoom({ client, onRestart }: { client: RoomClient; onRestart(): void }) {
  const snap = useSyncExternalStore(client.subscribe, client.getSnapshot, () => INITIAL);
  const { room } = snap;
  if (snap.status === "closed")
    return (
      <Frame>
        <p role="alert" className="mt-6 text-lg">
          {ERRORS[snap.error ?? "network"]}
        </p>
        <button type="button" className="btn-primary mt-6" onClick={onRestart}>
          Ouvrir un nouveau salon
        </button>
      </Frame>
    );
  if (!room)
    return (
      <Frame>
        <p role="status" className="mt-6 text-silver">
          Connexion au salon…
        </p>
      </Frame>
    );
  if (room.phase === "playing") return <SalonGame client={client} room={room} snap={snap} onRestart={onRestart} />;
  return <SalonLobby client={client} room={room} error={snap.error} />;
}

function QrCode({ value, label }: { value: string; label: string }) {
  const { data, size } = encode(value, { ecc: "M", border: 2 });
  const path = data.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x} ${y}h1v1h-1z`] : []))).join("");
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${size} ${size}`} className="aspect-square w-full rounded-2xl bg-white" shapeRendering="crispEdges">
      <path d={path} fill="#08090d" />
    </svg>
  );
}

function SalonLobby({ client, room, error }: { client: RoomClient; room: RoomInfo; error: RoomSnapshot["error"] }) {
  const id = useId();
  const link = typeof window === "undefined" ? "" : `${window.location.origin}/games/mini-golf-world/manette?salle=${room.code}`;
  const slots = Array.from({ length: ROOM_MAX_PLAYERS }, (_, seat) => room.players.find((p) => p.seat === seat) ?? null);

  return (
    <Frame>
      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,22rem)_1fr] lg:gap-12">
        <section aria-labelledby={`${id}-join`} className="salon-panel grid content-start gap-4 p-6">
          <h2 id={`${id}-join`} className="text-xl font-medium">
            Prenez une manette
          </h2>
          <p className="text-silver">Scannez ce code avec votre téléphone, ou ouvrez le lien et saisissez le code du salon.</p>
          {link && <QrCode value={link} label={`QR code du salon ${room.code}`} />}
          <p className="text-sm text-silver">
            Code du salon
            <span className="mt-1 block font-mono text-5xl tracking-[0.3em] text-ivory">{room.code}</span>
          </p>
          <p className="text-sm break-all text-silver">{link}</p>
        </section>

        <div className="grid content-start gap-8">
          <section aria-labelledby={`${id}-players`}>
            <h2 id={`${id}-players`} className="text-xl font-medium">
              Joueurs ({room.players.length}/{ROOM_MAX_PLAYERS})
            </h2>
            <ol className="mt-4 grid gap-3 sm:grid-cols-2">
              {slots.map((p, seat) => (
                <li key={seat} className={`salon-panel flex items-center gap-4 p-4 ${p ? "" : "opacity-70"}`}>
                  <span aria-hidden="true" className="size-10 shrink-0 rounded-full border-2 border-white/30" style={{ background: p ? PLAYER_COLORS[seat] : "transparent" }} />
                  <span className="min-w-0">
                    <span className="block truncate text-lg">{p ? p.name : "Place libre"}</span>
                    <span className="text-sm text-silver">
                      Balle {SEAT_NAMES[seat]?.toLowerCase()}
                      {p && !p.connected ? " · déconnecté" : ""}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <fieldset className="grid gap-3">
            <legend className="text-xl font-medium">Parcours</legend>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {COURSES.map((c) => (
                <label key={c.id} className="salon-panel salon-choice cursor-pointer p-4">
                  <input
                    type="radio"
                    name={`${id}-course`}
                    value={c.id}
                    checked={room.course === c.id}
                    onChange={() => client.send({ type: "course", course: c.id })}
                    className="sr-only"
                  />
                  <span className="block text-lg font-medium">{c.name}</span>
                  <span className="text-sm text-silver">
                    {c.holes.length} trous · par {coursePar(c)}
                  </span>
                  <span aria-hidden="true" className="salon-check">
                    Choisi
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div>
            <button type="button" className="btn-primary text-lg" disabled={room.players.length < 1} onClick={() => client.send({ type: "start" })}>
              Lancer la partie
            </button>
            <p role="status" className="mt-3 text-silver">
              {room.players.length < 1 ? "En attente d'un premier joueur…" : `${room.players.length} joueur${room.players.length > 1 ? "s" : ""} prêt${room.players.length > 1 ? "s" : ""}.`}
            </p>
            {error && (
              <p role="alert" className="mt-2 text-sm text-[#ff8a7a]">
                {ERRORS[error]}
              </p>
            )}
          </div>
        </div>
      </div>
      <p className="mt-10 text-sm text-silver">
        Chacun vise sur son téléphone : glisser vers la gauche ou la droite tourne la visée, tirer vers le bas dose la puissance, relâcher frappe.{" "}
        <Link href="/games/mini-golf-world" className="text-ivory underline underline-offset-4">
          Retour au jeu
        </Link>
      </p>
    </Frame>
  );
}

/** Coups joués, trou en cours compris pour le joueur actif (les autres ne l'ont pas encore commencé). */
function liveStrokes(s: MiniGolfState, i: number) {
  const card = s.players[i]!.scorecard;
  return totals(card).strokes + (i === s.currentPlayer && card[s.holeIndex]?.strokes == null ? s.strokes : 0);
}

type AimBuffer = { dx: number; power: number; fire: boolean };

function SalonGame({ client, room, snap, onRestart }: { client: RoomClient; room: RoomInfo; snap: RoomSnapshot; onRestart(): void }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<MiniGolfHandle | null>(null);
  const [state, setState] = useState<MiniGolfState | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<MiniGolfError | "crash" | null>(null);
  const [standings, setStandings] = useState<PlayerStanding[] | null>(null);
  const [muted, setMuted] = useState(false);
  const course = getCourse(room.course) ?? COURSES[0]!;
  const names = room.players.map((p) => p.name).join("\u0000");

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    let disposed = false;
    const aims = new Map<number, AimBuffer>();
    const offAim = client.onAim((m) => {
      const b = aims.get(m.seat) ?? { dx: 0, power: 0, fire: false };
      b.dx += m.dx;
      b.power = m.power;
      b.fire ||= m.fire;
      aims.set(m.seat, b);
    });
    let lastStatus = "";

    import("@nexus/mini-golf-world")
      .then(({ mountMiniGolf }) =>
        mountMiniGolf(stage, {
          sdk: createGuestSdk(window.localStorage),
          assetBase: "/assets/mini-golf-world",
          reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
          courseId: course.id,
          players: names.split("\u0000"),
          online: {
            seat: -1,
            onEntry: (fn) => client.onEntry(fn),
            send: (shot) => client.send({ type: "shot", ...shot }),
            remote: {
              read(seat) {
                const b = aims.get(seat) ?? { dx: 0, power: 0, fire: false };
                const out = { aimDelta: b.dx, power: b.power, fire: b.fire };
                // Seul le joueur actif vise : les envois des autres téléphones sont ignorés.
                for (const [s, o] of aims) {
                  o.dx = 0;
                  o.fire = false;
                  if (s !== seat) o.power = 0;
                }
                return out;
              },
            },
          },
          onState: (s) => {
            if (disposed) return;
            setState(s);
            const status: SalonStatus = {
              active: s.currentPlayer,
              hole: s.holeIndex,
              holes: s.holeCount,
              aiming: s.phase === "aiming",
              finished: s.phase === "finished",
              strokes: s.players.map((_, i) => liveStrokes(s, i)),
            };
            const key = JSON.stringify(status);
            if (key !== lastStatus && s.phase !== "loading") {
              lastStatus = key;
              client.send({ type: "status", status });
            }
          },
          onProgress: (p) => !disposed && setProgress(p),
          onError: (e) => !disposed && setError(e),
          onResult: () => {},
          onMatchResult: (st) => !disposed && setStandings(st),
        }),
      )
      .then((handle) => {
        if (disposed) return handle?.dispose();
        handleRef.current = handle;
      })
      .catch((err: unknown) => {
        console.error(err);
        if (!disposed) setError("crash");
      });

    return () => {
      disposed = true;
      offAim();
      handleRef.current?.dispose();
      handleRef.current = null;
    };
  }, [client, course.id, names]);

  useEffect(() => handleRef.current?.setMuted(muted), [muted]);

  const loading = !error && (!state || state.phase === "loading");
  const current = state ? state.players[state.currentPlayer] : null;
  const away = room.players.filter((p) => !p.connected && !p.forfeited);
  const connection =
    snap.status === "reconnecting"
      ? "Connexion perdue, reconnexion…"
      : away.length
        ? `${away.map((p) => p.name).join(", ")} : téléphone déconnecté, forfait dans 45 secondes sans retour.`
        : "";

  return (
    <main id="contenu" className="fixed inset-0 bg-void text-ivory">
      <h1 className="sr-only">Mode salon : {course.name}</h1>
      <div ref={stageRef} aria-hidden="true" className="absolute inset-0" />

      {state && !loading && (
        <>
          <section aria-label="Trou en cours" className="salon-panel absolute top-4 left-4 px-5 py-3">
            <p className="text-sm text-silver">
              Trou {state.holeIndex + 1}/{state.holeCount} · par {state.par}
            </p>
            <p className="font-display text-2xl">{state.holeName}</p>
          </section>

          <section aria-label="Scores" className="salon-panel absolute top-4 right-4 min-w-56 px-5 py-3">
            <h2 className="text-sm text-silver">Coups</h2>
            <ol className="mt-1 grid gap-1">
              {state.players.map((p, i) => (
                <li key={i} className="flex items-center justify-between gap-6">
                  <span className="flex items-center gap-2">
                    <span aria-hidden="true" className="size-3 rounded-full" style={{ background: p.color }} />
                    {p.name}
                    {i === state.currentPlayer && <span className="sr-only"> (joue)</span>}
                  </span>
                  <span className="tabular-nums">{liveStrokes(state, i)}</span>
                </li>
              ))}
            </ol>
          </section>

          {current && state.phase !== "finished" && (
            <p role="status" className="salon-panel absolute inset-x-0 bottom-6 mx-auto flex w-fit max-w-[90vw] items-center gap-3 px-6 py-3 text-xl">
              <span aria-hidden="true" className="size-5 rounded-full" style={{ background: current.color }} />
              <span>
                <strong>{current.name}</strong>
                {state.phase === "aiming" ? " : visez sur votre téléphone" : ` · coup ${state.strokes}`}
              </span>
            </p>
          )}

          <p aria-live="polite" className={`salon-panel absolute inset-x-0 top-1/3 mx-auto w-fit px-8 py-4 font-display text-5xl ${state.event ? "" : "sr-only"}`}>
            {state.event?.title}
            <span className="sr-only"> {state.event?.message}</span>
          </p>

          <button type="button" className="btn-ghost absolute bottom-6 left-4" aria-pressed={muted} onClick={() => setMuted((m) => !m)}>
            {muted ? "Son coupé" : "Son actif"}
          </button>
        </>
      )}

      {loading && (
        <div className="absolute inset-0 grid place-items-center">
          <div className="w-72">
            <p id="salon-loading" className="text-center">
              Chargement du parcours…
            </p>
            <div role="progressbar" aria-labelledby="salon-loading" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
              <div className="h-full bg-cyan transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="absolute inset-0 grid place-items-center bg-void/90 p-6 text-center">
          <div>
            <p className="text-lg">{error === "webgl" ? "Cet écran ne prend pas en charge WebGL 2." : "Le parcours n'a pas pu être chargé."}</p>
            <button type="button" className="btn-primary mt-6" onClick={onRestart}>
              Ouvrir un nouveau salon
            </button>
          </div>
        </div>
      )}

      {standings && (
        <section aria-labelledby="salon-podium" className="absolute inset-0 grid place-items-center bg-void/80 p-6 backdrop-blur">
          <div className="salon-panel w-full max-w-lg p-8">
            <h2 id="salon-podium" className="font-display text-5xl">
              Classement
            </h2>
            <ol className="mt-6 grid gap-3 text-xl">
              {standings.map((s) => (
                <li key={s.name} className="flex items-center justify-between gap-4">
                  <span className="flex items-center gap-3">
                    <span className="w-8 text-silver">{s.rank}.</span>
                    <span aria-hidden="true" className="size-4 rounded-full" style={{ background: s.color }} />
                    {s.name}
                  </span>
                  <span className="tabular-nums">
                    {s.strokes} coups ({formatToPar(s.toPar)})
                  </span>
                </li>
              ))}
            </ol>
            <div className="mt-8 flex flex-wrap gap-3">
              <button type="button" className="btn-primary" onClick={onRestart}>
                Nouveau salon
              </button>
              <Link href="/games/mini-golf-world" className="btn-ghost">
                Quitter
              </Link>
            </div>
          </div>
        </section>
      )}

      <p role="status" className={`salon-panel pointer-events-none absolute inset-x-0 top-24 mx-auto w-fit max-w-[90vw] px-4 py-2 text-center text-sm ${connection ? "" : "sr-only"}`}>
        {connection}
      </p>
    </main>
  );
}
