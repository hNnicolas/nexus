"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from "react";
import { PLAYER_COLORS } from "@nexus/mini-golf-world/rules";
import { PLAYER_NAME_MAX, ROOM_CODE_LENGTH, isRoomCode, type RoomErrorCode, type RoomInfo, type SalonStatus } from "@nexus/shared-types";
import { REALTIME_URL, RoomClient, tokenKey, type RoomSnapshot } from "@/lib/realtime";
import { SEAT_NAMES } from "@/components/game/salon-seats";

const ERRORS: Record<RoomErrorCode | "network", string> = {
  "not-found": "Ce salon n'existe pas ou a expiré.",
  full: "Le salon est complet (4 joueurs).",
  started: "La partie a déjà commencé dans ce salon.",
  invalid: "Le serveur a refusé une action.",
  "not-host": "Seul l'écran du salon peut faire cela.",
  "too-few": "Il faut au moins un joueur.",
  limit: "Le salon a atteint sa limite de coups.",
  network: "La connexion au serveur de jeu a été perdue.",
};

const NAME_KEY = "nexus:golf:name";
const INITIAL: RoomSnapshot = { status: "connecting", seat: null, room: null, error: null, salon: null };
/** Mêmes réglages que le glisser à la souris du jeu. */
const DRAG_AIM = 0.007;
const DRAG_POWER_PX = 170;
const BUTTON_AIM = 0.04;
const SEND_MS = 66;

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main id="contenu" className="salon-bg min-h-dvh px-5 py-8 text-ivory">
      <p className="eyebrow">Mini Golf World</p>
      <h1 className="font-display mt-2 text-4xl">Manette</h1>
      {children}
    </main>
  );
}

export function GolfController() {
  const router = useRouter();
  const pathname = usePathname();
  const code = useSearchParams().get("salle")?.toUpperCase() ?? "";
  const [client, setClient] = useState<RoomClient | null>(null);

  useEffect(() => () => client?.close(), [client]);

  if (!REALTIME_URL)
    return (
      <Shell>
        <p className="mt-6 text-silver">Le mode salon n&apos;est pas activé sur ce site.</p>
      </Shell>
    );
  if (!client)
    return (
      <Shell>
        <JoinForm
          initialCode={code}
          onJoin={(c) => {
            setClient(c);
            router.replace(`${pathname}?salle=${c.code}`);
          }}
        />
      </Shell>
    );
  return (
    <ControllerRoom
      client={client}
      onLeave={() => {
        client.close();
        setClient(null);
      }}
    />
  );
}

function JoinForm({ initialCode, onJoin }: { initialCode: string; onJoin(client: RoomClient): void }) {
  const id = useId();
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? "");
  const [code, setCode] = useState(initialCode);
  const [error, setError] = useState<string | null>(null);
  const back = isRoomCode(initialCode) && sessionStorage.getItem(tokenKey(initialCode)) !== null;

  return (
    <form
      className="mt-8 grid max-w-sm gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!isRoomCode(code)) {
          setError(`Le code du salon compte ${ROOM_CODE_LENGTH} caractères, affichés sur l'écran.`);
          return;
        }
        const n = name.trim().slice(0, PLAYER_NAME_MAX);
        if (n) localStorage.setItem(NAME_KEY, n);
        onJoin(new RoomClient(code, n));
      }}
    >
      <div>
        <label htmlFor={`${id}-name`} className="text-sm text-silver">
          Votre nom
        </label>
        <input
          id={`${id}-name`}
          value={name}
          maxLength={PLAYER_NAME_MAX}
          autoComplete="nickname"
          placeholder="Joueur"
          onChange={(e) => setName(e.target.value)}
          className="mt-2 block w-full rounded-xl border border-line bg-void px-3 py-3 text-lg text-ivory"
        />
      </div>
      <div>
        <label htmlFor={`${id}-code`} className="text-sm text-silver">
          Code du salon
        </label>
        <input
          id={`${id}-code`}
          value={code}
          maxLength={ROOM_CODE_LENGTH}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-describedby={`${id}-error`}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
          className="mt-2 block w-full rounded-xl border border-line bg-void px-3 py-3 font-mono text-2xl tracking-[0.3em] text-ivory uppercase"
        />
      </div>
      <button type="submit" className="btn-primary justify-self-start text-lg">
        {back ? "Reprendre ma manette" : "Prendre une manette"}
      </button>
      <p id={`${id}-error`} role="alert" className="min-h-6 text-sm text-[#ff8a7a]">
        {error}
      </p>
    </form>
  );
}

function ControllerRoom({ client, onLeave }: { client: RoomClient; onLeave(): void }) {
  const snap = useSyncExternalStore(client.subscribe, client.getSnapshot, () => INITIAL);
  const { room, seat, salon } = snap;

  if (snap.status === "closed")
    return (
      <Shell>
        <p role="alert" className="mt-6 text-lg">
          {ERRORS[snap.error ?? "network"]}
        </p>
        <button type="button" className="btn-primary mt-6" onClick={onLeave}>
          Retour
        </button>
      </Shell>
    );
  if (!room || seat === null)
    return (
      <Shell>
        <p role="status" className="mt-6 text-silver">
          Connexion au salon…
        </p>
      </Shell>
    );

  const me = room.players[seat];
  const color = PLAYER_COLORS[seat] ?? "#ffffff";
  const myTurn = room.phase === "playing" && salon !== null && !salon.finished && salon.active === seat && salon.aiming;

  return (
    <main id="contenu" className="salon-bg flex min-h-dvh flex-col gap-4 px-4 py-5 text-ivory">
      <header className="flex items-center gap-3">
        <span aria-hidden="true" className="size-9 shrink-0 rounded-full border-2 border-white/40" style={{ background: color }} />
        <div className="min-w-0">
          <h1 className="truncate text-xl font-medium">{me?.name ?? "Joueur"}</h1>
          <p className="text-sm text-silver">
            Balle {SEAT_NAMES[seat]?.toLowerCase()} · salon {room.code}
          </p>
        </div>
      </header>
      {snap.status === "reconnecting" && (
        <p role="status" className="salon-panel px-4 py-2 text-sm">
          Connexion perdue, reconnexion…
        </p>
      )}
      {room.phase === "lobby" ? (
        <Waiting room={room} />
      ) : myTurn ? (
        <AimPad client={client} color={color} />
      ) : (
        <Spectating room={room} seat={seat} salon={salon} />
      )}
      {snap.error && snap.error !== "network" && (
        <p role="alert" className="text-sm text-[#ff8a7a]">
          {ERRORS[snap.error]}
        </p>
      )}
    </main>
  );
}

function Waiting({ room }: { room: RoomInfo }) {
  return (
    <section aria-label="Salle d'attente" className="grid gap-4">
      <p role="status" className="salon-panel px-5 py-4 text-lg">
        Vous êtes dans le salon. La partie se lance depuis l&apos;écran.
      </p>
      <ol className="grid gap-2">
        {room.players.map((p) => (
          <li key={p.seat} className="flex items-center gap-3">
            <span aria-hidden="true" className="size-4 rounded-full" style={{ background: PLAYER_COLORS[p.seat] }} />
            {p.name}
          </li>
        ))}
      </ol>
      <p className="text-sm text-silver">
        Quand ce sera votre tour, ce téléphone vibrera et affichera la zone de visée.{" "}
        <Link href="/games/mini-golf-world" className="text-ivory underline underline-offset-4">
          Quitter
        </Link>
      </p>
    </section>
  );
}

function Spectating({ room, seat, salon }: { room: RoomInfo; seat: number; salon: SalonStatus | null }) {
  const active = salon ? room.players[salon.active] : null;
  return (
    <section aria-label="Partie en cours" className="grid gap-4">
      <p role="status" className="salon-panel px-5 py-4 text-lg">
        {!salon
          ? "Chargement du parcours sur l'écran…"
          : salon.finished
            ? "Partie terminée : le classement est sur l'écran."
            : salon.active === seat
              ? "Votre balle roule…"
              : `Au tour de ${active?.name ?? "l'adversaire"}.`}
      </p>
      {salon && (
        <dl className="grid grid-cols-2 gap-3">
          <div className="salon-panel px-4 py-3">
            <dt className="text-sm text-silver">Trou</dt>
            <dd className="text-2xl">
              {Math.min(salon.hole + 1, salon.holes)}/{salon.holes}
            </dd>
          </div>
          <div className="salon-panel px-4 py-3">
            <dt className="text-sm text-silver">Vos coups</dt>
            <dd className="text-2xl tabular-nums">{salon.strokes[seat] ?? 0}</dd>
          </div>
        </dl>
      )}
    </section>
  );
}

/** Zone de visée : glisser horizontalement tourne, tirer vers le bas dose, relâcher frappe. Boutons et curseur en alternative. */
function AimPad({ client, color }: { client: RoomClient; color: string }) {
  const id = useId();
  const [power, setPower] = useState(0);
  const pending = useRef({ dx: 0, power: 0, dirty: false });
  const drag = useRef<{ id: number; y: number; lastX: number } | null>(null);

  useEffect(() => {
    navigator.vibrate?.(80);
    const timer = setInterval(() => {
      const p = pending.current;
      if (!p.dirty) return;
      client.send({ type: "aim", dx: p.dx, power: p.power, fire: false });
      p.dx = 0;
      p.dirty = false;
    }, SEND_MS);
    return () => clearInterval(timer);
  }, [client]);

  const update = (dx: number, next: number) => {
    const p = pending.current;
    p.dx = Math.max(-10, Math.min(10, p.dx + dx));
    p.power = Math.min(1, Math.max(0, next));
    p.dirty = true;
    setPower(p.power);
  };

  const fire = () => {
    const p = pending.current;
    if (p.power <= 0.02) return;
    client.send({ type: "aim", dx: p.dx, power: p.power, fire: true });
    navigator.vibrate?.(30);
    p.dx = 0;
    p.power = 0;
    p.dirty = false;
    setPower(0);
  };

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, y: e.clientY, lastX: e.clientX };
    update(0, 0);
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    update(-(e.clientX - d.lastX) * DRAG_AIM, (e.clientY - d.y) / DRAG_POWER_PX);
    d.lastX = e.clientX;
  };
  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current?.id !== e.pointerId) return;
    drag.current = null;
    fire();
  };

  const pct = Math.round(power * 100);
  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-1 flex-col gap-4">
      <h2 id={`${id}-title`} role="status" className="text-2xl font-medium">
        À vous de jouer !
      </h2>
      <div
        aria-hidden="true"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        className="salon-pad relative flex min-h-64 flex-1 touch-none flex-col items-center justify-center gap-3 rounded-3xl text-center select-none"
        style={{ borderColor: color }}
      >
        <span className="text-lg">Glissez ← → pour viser</span>
        <span className="text-lg">Tirez ↓ pour la puissance, relâchez pour frapper</span>
        <span className="absolute inset-x-6 bottom-6 h-3 overflow-hidden rounded-full bg-white/10">
          <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <button type="button" className="btn-ghost justify-center py-4 text-lg" onClick={() => update(BUTTON_AIM, pending.current.power)}>
          ← Viser à gauche
        </button>
        <button type="button" className="btn-ghost justify-center py-4 text-lg" onClick={() => update(-BUTTON_AIM, pending.current.power)}>
          Viser à droite →
        </button>
      </div>
      <div>
        <label htmlFor={`${id}-power`} className="text-sm text-silver">
          Puissance : {pct} %
        </label>
        <input
          id={`${id}-power`}
          type="range"
          min={0}
          max={100}
          step={5}
          value={pct}
          onChange={(e) => update(0, Number(e.target.value) / 100)}
          className="mt-2 block w-full"
        />
      </div>
      <button type="button" className="btn-primary justify-center py-4 text-xl" disabled={power <= 0.02} onClick={fire}>
        Frapper
      </button>
    </section>
  );
}
