"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { PLAYER_NAME_MAX, ROOM_CODE_LENGTH, isRoomCode, type RoomErrorCode, type RoomInfo } from "@nexus/shared-types";
import { COURSES, getCourse } from "@nexus/mini-golf-world/courses";
import { useAuth } from "@/components/auth/auth-provider";
import { MiniGolfPlayer, type RoomSession } from "@/components/game/mini-golf-player";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { REALTIME_URL, RoomClient, createRoom, tokenKey, type RoomSnapshot } from "@/lib/realtime";

const ERRORS: Record<RoomErrorCode | "network", string> = {
  "not-found": "Cette salle n'existe pas ou a expiré.",
  full: "Cette salle est complète (4 joueurs).",
  started: "La partie a déjà commencé dans cette salle.",
  invalid: "Le serveur a refusé une action.",
  "not-host": "Seul l'hôte peut faire cela.",
  "too-few": "Il faut au moins deux joueurs pour lancer la partie.",
  limit: "La salle a atteint sa limite de coups.",
  network: "La connexion au serveur de jeu a été perdue.",
};

const NAME_KEY = "nexus:golf:name";

function Shell({ children }: { children: ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main id="contenu" className="mx-auto min-h-[70dvh] max-w-3xl px-5 pt-32 pb-20 sm:px-8">
        <p className="eyebrow">Mini Golf World</p>
        <h1 className="font-display mt-3 text-5xl">Jouer en ligne</h1>
        {children}
      </main>
      <SiteFooter />
    </>
  );
}

export function OnlineGolf() {
  const router = useRouter();
  const pathname = usePathname();
  const code = useSearchParams().get("salle")?.toUpperCase() ?? null;
  const [client, setClient] = useState<RoomClient | null>(null);

  useEffect(() => () => client?.close(), [client]);

  if (!REALTIME_URL)
    return (
      <Shell>
        <p className="mt-6 max-w-xl text-silver">
          Le jeu en ligne n&apos;est pas encore activé sur ce site. En attendant, jouez à plusieurs sur le même écran depuis la{" "}
          <Link href="/games/mini-golf-world#a-plusieurs" className="text-ivory underline underline-offset-4">
            page du jeu
          </Link>
          .
        </p>
      </Shell>
    );

  if (!client)
    return (
      <Shell>
        <RoomEntry
          initialCode={code}
          onReady={(c) => {
            setClient(c);
            router.replace(`${pathname}?salle=${c.code}`);
          }}
        />
      </Shell>
    );

  return (
    <RoomView
      client={client}
      onLeave={() => {
        setClient(null);
        router.replace(pathname);
      }}
    />
  );
}

function RoomEntry({ initialCode, onReady }: { initialCode: string | null; onReady(client: RoomClient): void }) {
  const id = useId();
  const { state: auth } = useAuth();
  // Rendu côté client uniquement (useSearchParams sous Suspense) : le stockage du navigateur est lisible.
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? "");
  const seated = initialCode !== null && isRoomCode(initialCode) && sessionStorage.getItem(tokenKey(initialCode)) !== null;
  const accountName = auth.status === "authenticated" ? auth.profile.displayName : "";
  const [course, setCourse] = useState(COURSES[0]!.id);
  const [code, setCode] = useState(initialCode ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const playerName = () => {
    const n = (name.trim() || accountName).slice(0, PLAYER_NAME_MAX);
    if (n) localStorage.setItem(NAME_KEY, n);
    return n;
  };

  return (
    <div className="mt-8 grid gap-8">
      {seated && (
        <div className="rounded-2xl border border-cyan/60 bg-coal p-6">
          <p>Vous avez une place dans la salle {initialCode}.</p>
          <button type="button" className="btn-primary mt-4" onClick={() => onReady(new RoomClient(initialCode, playerName()))}>
            Revenir dans la salle
          </button>
        </div>
      )}
      <div>
        <label htmlFor={`${id}-name`} className="text-sm text-silver">
          Votre nom
        </label>
        <input
          id={`${id}-name`}
          value={name}
          maxLength={PLAYER_NAME_MAX}
          autoComplete="nickname"
          placeholder={accountName || "Joueur"}
          onChange={(e) => setName(e.target.value)}
          className="mt-2 block w-full max-w-sm rounded-xl border border-line bg-void px-3 py-2 text-ivory"
        />
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <form
          aria-labelledby={`${id}-create`}
          className="grid content-start gap-4 rounded-2xl border border-line bg-coal p-6"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              onReady(new RoomClient(await createRoom(course), playerName()));
            } catch {
              setError("Impossible de créer la salle pour le moment. Réessayez dans un instant.");
              setBusy(false);
            }
          }}
        >
          <h2 id={`${id}-create`} className="text-lg font-medium">
            Créer une salle
          </h2>
          <div>
            <label htmlFor={`${id}-course`} className="text-sm text-silver">
              Parcours
            </label>
            <select
              id={`${id}-course`}
              value={course}
              onChange={(e) => setCourse(e.target.value)}
              className="mt-2 block w-full rounded-xl border border-line bg-void px-3 py-2 text-ivory"
            >
              {COURSES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn-primary justify-self-start" disabled={busy} aria-busy={busy}>
            {busy ? "Création…" : "Créer la salle"}
          </button>
        </form>

        <form
          aria-labelledby={`${id}-join`}
          className="grid content-start gap-4 rounded-2xl border border-line bg-coal p-6"
          onSubmit={(e) => {
            e.preventDefault();
            if (!isRoomCode(code)) {
              setError(`Le code d'une salle compte ${ROOM_CODE_LENGTH} caractères (lettres et chiffres).`);
              return;
            }
            onReady(new RoomClient(code, playerName()));
          }}
        >
          <h2 id={`${id}-join`} className="text-lg font-medium">
            Rejoindre une salle
          </h2>
          <div>
            <label htmlFor={`${id}-code`} className="text-sm text-silver">
              Code de la salle
            </label>
            <input
              id={`${id}-code`}
              value={code}
              maxLength={ROOM_CODE_LENGTH}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
              className="mt-2 block w-full rounded-xl border border-line bg-void px-3 py-2 font-mono tracking-[0.3em] text-ivory uppercase"
            />
          </div>
          <button type="submit" className="btn-ghost justify-self-start">
            Rejoindre
          </button>
        </form>
      </div>

      <p role="alert" className="min-h-6 text-sm text-[#ff8a7a]">
        {error}
      </p>
      <p className="text-sm text-silver">
        De 2 à 4 joueurs, chacun sur son appareil. Les parties en ligne ne comptent pas pour le classement ; un joueur absent plus de 45 secondes est
        déclaré forfait.
      </p>
    </div>
  );
}

const INITIAL: RoomSnapshot = { status: "connecting", seat: null, room: null, error: null, salon: null };

function RoomView({ client, onLeave }: { client: RoomClient; onLeave(): void }) {
  const snap = useSyncExternalStore(client.subscribe, client.getSnapshot, () => INITIAL);
  const { room, seat } = snap;
  const playing = room?.phase === "playing" && seat !== null;
  const names = room?.players.map((p) => p.name).join("\u0000") ?? "";

  const session = useMemo<RoomSession | null>(
    () =>
      playing && room
        ? {
            seat: seat!,
            courseId: room.course,
            players: names.split("\u0000"),
            onEntry: (fn) => client.onEntry(fn),
            send: (shot) => client.send({ type: "shot", ...shot }),
          }
        : null,
    // La session ne doit changer qu'au lancement : la connexion des joueurs évolue sans relancer le jeu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [playing, seat, client, room?.course, names],
  );

  if (session && room)
    return (
      <>
        <MiniGolfPlayer room={session} />
        <ConnectionBanner snap={snap} room={room} />
      </>
    );

  return (
    <Shell>
      {snap.status === "closed" ? (
        <div className="mt-8">
          <p role="alert" className="text-lg">
            {ERRORS[snap.error ?? "network"]}
          </p>
          <button type="button" className="btn-primary mt-6" onClick={onLeave}>
            Retour
          </button>
        </div>
      ) : !room ? (
        <p role="status" className="mt-8 text-silver">
          Connexion à la salle…
        </p>
      ) : (
        <Lobby client={client} room={room} seat={seat} error={snap.error} onLeave={onLeave} />
      )}
    </Shell>
  );
}

function Lobby({ client, room, seat, error, onLeave }: { client: RoomClient; room: RoomInfo; seat: number | null; error: RoomSnapshot["error"]; onLeave(): void }) {
  const id = useId();
  const [copied, setCopied] = useState(false);
  const isHost = seat === room.host;
  const course = getCourse(room.course);
  const link = typeof window === "undefined" ? "" : `${window.location.origin}/games/mini-golf-world/en-ligne?salle=${room.code}`;

  return (
    <div className="mt-8 grid gap-8">
      <section aria-labelledby={`${id}-code`} className="rounded-2xl border border-line bg-coal p-6">
        <h2 id={`${id}-code`} className="text-sm text-silver">
          Code de la salle
        </h2>
        <p className="mt-2 font-mono text-5xl tracking-[0.3em]">{room.code}</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="btn-ghost"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                setCopied(true);
              } catch {
                setCopied(false);
              }
            }}
          >
            Copier le lien d&apos;invitation
          </button>
          <p role="status" className="text-sm text-silver">
            {copied ? "Lien copié." : ""}
          </p>
        </div>
      </section>

      <section aria-labelledby={`${id}-players`}>
        <h2 id={`${id}-players`} className="text-lg font-medium">
          Joueurs ({room.players.length}/4)
        </h2>
        <ul className="mt-3 grid gap-2">
          {room.players.map((p) => (
            <li key={p.seat} className="flex items-center justify-between rounded-xl border border-line px-4 py-2">
              <span>
                {p.name}
                {p.seat === seat && <span className="text-silver"> (vous)</span>}
              </span>
              <span className="text-sm text-silver">{p.seat === room.host ? "Hôte" : p.connected ? "Prêt" : "Déconnecté"}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby={`${id}-course`} className="grid gap-4">
        {isHost ? (
          <div>
            <label id={`${id}-course`} htmlFor={`${id}-course-select`} className="text-lg font-medium">
              Parcours
            </label>
            <select
              id={`${id}-course-select`}
              value={room.course}
              onChange={(e) => client.send({ type: "course", course: e.target.value })}
              className="mt-2 block w-full max-w-sm rounded-xl border border-line bg-void px-3 py-2 text-ivory"
            >
              {COURSES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <p id={`${id}-course`}>
            Parcours : <strong>{course?.name}</strong>
          </p>
        )}
        {isHost ? (
          <div>
            <button type="button" className="btn-primary" disabled={room.players.length < 2} onClick={() => client.send({ type: "start" })}>
              Lancer la partie
            </button>
            {room.players.length < 2 && <p className="mt-2 text-sm text-silver">Partagez le code : il faut au moins un autre joueur.</p>}
          </div>
        ) : (
          <p role="status" className="text-silver">
            En attente du lancement par l&apos;hôte…
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-[#ff8a7a]">
            {ERRORS[error]}
          </p>
        )}
      </section>

      <button
        type="button"
        className="btn-ghost justify-self-start"
        onClick={() => {
          client.close();
          onLeave();
        }}
      >
        Quitter la salle
      </button>
    </div>
  );
}

function ConnectionBanner({ snap, room }: { snap: RoomSnapshot; room: RoomInfo }) {
  const away = room.players.filter((p) => !p.connected && !p.forfeited && p.seat !== snap.seat);
  const forfeited = room.players.filter((p) => p.forfeited);
  const message =
    snap.status === "reconnecting"
      ? "Connexion perdue, reconnexion…"
      : snap.status === "closed"
        ? ERRORS[snap.error ?? "network"]
        : away.length
          ? `${away.map((p) => p.name).join(", ")} : déconnecté, forfait dans 45 secondes sans retour.`
          : forfeited.length
            ? `Forfait : ${forfeited.map((p) => p.name).join(", ")}.`
            : "";
  return (
    <p role="status" className={`pointer-events-none fixed inset-x-0 top-24 mx-auto w-fit max-w-[90vw] rounded-full bg-void/80 px-4 py-2 text-center text-sm backdrop-blur ${message ? "" : "sr-only"}`}>
      {message}
    </p>
  );
}
