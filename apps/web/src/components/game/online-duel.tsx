"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { FIGHTERS, FIGHTER_IDS, STAGES, STAGE_IDS, type FighterId, type StageId } from "@nexus/lantern-duel";
import { PLAYER_NAME_MAX, ROOM_CODE_LENGTH, isRoomCode, type DuelRoomInfo } from "@nexus/shared-types";
import { useAuth } from "@/components/auth/auth-provider";
import { DuelPlayer, type OnlineFight } from "@/components/game/duel-player";
import { DuelClient, createDuelRoom, duelTokenKey, type DuelSnapshot } from "@/lib/duel-realtime";
import { REALTIME_URL } from "@/lib/realtime";

const ERRORS: Record<NonNullable<DuelSnapshot["error"]>, string> = {
  "not-found": "Cette salle n'existe pas ou a expiré.",
  full: "Cette salle est complète : un duel se joue à deux.",
  started: "Un combat est déjà en cours dans cette salle.",
  invalid: "Le serveur a refusé une action.",
  "not-host": "Seul l'hôte peut faire cela.",
  "not-ready": "Les deux joueurs doivent être connectés et avoir choisi leur combattant.",
  network: "La connexion au serveur de jeu a été perdue.",
  desync: "Les deux écrans ne voient plus le même combat. Revenez en salle d'attente pour relancer un duel.",
};

const NAME_KEY = "nexus:duel:name";
const fighterOf = (id: string | null): FighterId => (id && id in FIGHTERS ? (id as FighterId) : "tetsu");
const stageOf = (id: string): StageId => (id in STAGES ? (id as StageId) : "dojo");

function Shell({ children }: { children: ReactNode }) {
  return (
    <main id="contenu" className="min-h-screen bg-[#1b1534] text-ivory">
      <div className="mx-auto max-w-4xl px-5 py-8">
        <p className="eyebrow">
          <Link href="/games/lantern-duel" className="underline-offset-4 hover:underline">
            Lantern Duel
          </Link>
        </p>
        <h1 className="font-display mt-2 text-5xl">Duel en ligne</h1>
        {children}
      </div>
    </main>
  );
}

export function OnlineDuel() {
  const router = useRouter();
  const pathname = usePathname();
  const code = useSearchParams().get("salle")?.toUpperCase() ?? null;
  const [client, setClient] = useState<DuelClient | null>(null);

  useEffect(() => () => client?.close(), [client]);

  if (!REALTIME_URL)
    return (
      <Shell>
        <p className="mt-6 max-w-xl text-silver">
          Le jeu en ligne n&apos;est pas encore activé sur ce site. En attendant, affrontez un ami sur le même clavier depuis{" "}
          <Link href="/games/lantern-duel/play" className="text-ivory underline underline-offset-4">
            le jeu
          </Link>
          .
        </p>
      </Shell>
    );

  if (!client)
    return (
      <Shell>
        <Entry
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
        client.close();
        setClient(null);
        router.replace(pathname);
      }}
    />
  );
}

function Entry({ initialCode, onReady }: { initialCode: string | null; onReady(client: DuelClient): void }) {
  const id = useId();
  const { state: auth } = useAuth();
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? "");
  const seated = initialCode !== null && isRoomCode(initialCode) && sessionStorage.getItem(duelTokenKey(initialCode)) !== null;
  const accountName = auth.status === "authenticated" ? auth.profile.displayName : "";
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
        <div className="rounded-2xl border border-[#ffb46b]/60 bg-ivory/5 p-6">
          <p>Vous avez une place dans la salle {initialCode}.</p>
          <button type="button" className="btn-primary mt-4" onClick={() => onReady(new DuelClient(initialCode, playerName()))}>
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
          className="mt-2 block w-full max-w-sm rounded-xl border border-ivory/20 bg-void px-3 py-2 text-ivory"
        />
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <form
          aria-labelledby={`${id}-create`}
          className="grid content-start gap-4 rounded-2xl border border-ivory/15 bg-ivory/5 p-6"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              onReady(new DuelClient(await createDuelRoom(), playerName()));
            } catch {
              setError("Impossible de créer la salle pour le moment. Réessayez dans un instant.");
              setBusy(false);
            }
          }}
        >
          <h2 id={`${id}-create`} className="text-lg font-medium">
            Créer une salle
          </h2>
          <p className="text-sm text-silver">Vous recevez un code à partager avec votre adversaire.</p>
          <button type="submit" className="btn-primary justify-self-start" disabled={busy} aria-busy={busy}>
            {busy ? "Création…" : "Créer la salle"}
          </button>
        </form>

        <form
          aria-labelledby={`${id}-join`}
          className="grid content-start gap-4 rounded-2xl border border-ivory/15 bg-ivory/5 p-6"
          onSubmit={(e) => {
            e.preventDefault();
            if (!isRoomCode(code)) {
              setError(`Le code d'une salle compte ${ROOM_CODE_LENGTH} caractères (lettres et chiffres).`);
              return;
            }
            onReady(new DuelClient(code, playerName()));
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
              className="mt-2 block w-full rounded-xl border border-ivory/20 bg-void px-3 py-2 font-mono tracking-[0.3em] text-ivory uppercase"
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
        Un duel à deux, chacun sur son appareil. Chaque action est appliquée avec un léger délai (moins de 70 ms) pour que les deux écrans restent identiques. Un joueur absent
        plus de 45 secondes libère sa place.
      </p>
    </div>
  );
}

const INITIAL: DuelSnapshot = { status: "connecting", seat: null, room: null, error: null, fight: null };

function RoomView({ client, onLeave }: { client: DuelClient; onLeave(): void }) {
  const snap = useSyncExternalStore(client.subscribe, client.getSnapshot, () => INITIAL);
  const { room, seat, fight } = snap;
  const p1 = room?.players.find((p) => p.seat === 0);
  const p2 = room?.players.find((p) => p.seat === 1);
  const opponent = room?.players.find((p) => p.seat !== seat);

  const notice =
    snap.status === "reconnecting"
      ? "Connexion perdue, reconnexion…"
      : snap.error === "desync" || snap.status === "closed"
        ? ERRORS[snap.error ?? "network"]
        : opponent && !opponent.connected
          ? `${opponent.name} s'est déconnecté : le combat reprend à son retour (45 secondes au plus).`
          : null;

  const online = useMemo<OnlineFight | null>(
    () =>
      fight && room && p1 && p2
        ? {
            p1: fighterOf(p1.fighter),
            p2: fighterOf(p2.fighter),
            stage: stageOf(room.stage),
            key: fight.match,
            link: fight.link,
            notice: null,
            onRematch: () => client.send({ type: "lobby" }),
            onLeave,
          }
        : null,
    // Le combat ne se remonte qu'à un nouveau numéro de combat.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fight, client],
  );

  if (online) return <DuelPlayer online={{ ...online, notice }} />;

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
      ) : !room || seat === null ? (
        <p role="status" className="mt-8 text-silver">
          Connexion à la salle…
        </p>
      ) : (
        <Lobby client={client} room={room} seat={seat} error={snap.error} onLeave={onLeave} />
      )}
    </Shell>
  );
}

function Lobby({ client, room, seat, error, onLeave }: { client: DuelClient; room: DuelRoomInfo; seat: 0 | 1; error: DuelSnapshot["error"]; onLeave(): void }) {
  const id = useId();
  const [copied, setCopied] = useState(false);
  const host = room.players.reduce<number>((h, p) => Math.min(h, p.seat), 1);
  const isHost = seat === host;
  const me = room.players.find((p) => p.seat === seat);
  const ready = room.players.length === 2 && room.players.every((p) => p.connected && p.fighter);
  const link = typeof window === "undefined" ? "" : `${window.location.origin}/games/lantern-duel/en-ligne?salle=${room.code}`;

  return (
    <div className="mt-8 grid gap-8">
      <section aria-labelledby={`${id}-code`} className="rounded-2xl border border-ivory/15 bg-ivory/5 p-6">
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
          Combattants ({room.players.length}/2)
        </h2>
        <ul className="mt-3 grid gap-2">
          {room.players.map((p) => (
            <li key={p.seat} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ivory/15 px-4 py-2">
              <span>
                {p.name}
                {p.seat === seat && <span className="text-silver"> (vous)</span>}
                <span className="text-silver"> · {p.seat === 0 ? "à gauche" : "à droite"}</span>
              </span>
              <span className="text-sm text-silver">
                {p.fighter && p.fighter in FIGHTERS ? FIGHTERS[p.fighter as FighterId].name : "choisit son combattant…"}
                {!p.connected && " · déconnecté"}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <fieldset>
        <legend className="text-lg font-medium">Votre combattant</legend>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {FIGHTER_IDS.map((fid) => {
            const f = FIGHTERS[fid];
            return (
              <label key={fid} className="cursor-pointer rounded-xl border-2 border-ivory/15 bg-ivory/5 px-3 py-2 has-checked:border-[#ffb46b] has-checked:bg-[#ffb46b]/10 has-focus-visible:outline-2 has-focus-visible:outline-ivory">
                <input type="radio" name="duel-online-fighter" value={fid} checked={me?.fighter === fid} onChange={() => client.send({ type: "pick", fighter: fid })} className="sr-only" />
                <span className="flex items-center gap-2 font-semibold">
                  <span aria-hidden="true" className="size-3 rounded-full" style={{ background: f.color }} />
                  {f.name}
                  {me?.fighter === fid && <span className="ml-auto text-xs text-[#ffb46b]">✓</span>}
                </span>
                <span className="block text-xs text-silver">{f.title}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {isHost ? (
        <div>
          <label htmlFor={`${id}-stage`} className="text-lg font-medium">
            Arène
          </label>
          <select
            id={`${id}-stage`}
            value={room.stage}
            onChange={(e) => client.send({ type: "stage", stage: e.target.value })}
            className="mt-2 block w-full max-w-sm rounded-xl border border-ivory/20 bg-void px-3 py-2 text-ivory"
          >
            {STAGE_IDS.map((sid) => (
              <option key={sid} value={sid}>
                {STAGES[sid].name}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <p>
          Arène : <strong>{STAGES[stageOf(room.stage)].name}</strong>
        </p>
      )}

      <div>
        {isHost ? (
          <>
            <button type="button" className="btn-primary" disabled={!ready} onClick={() => client.send({ type: "start" })}>
              Lancer le duel
            </button>
            {!ready && (
              <p className="mt-2 text-sm text-silver">
                {room.players.length < 2 ? "Partagez le code : il faut un adversaire." : "Les deux joueurs doivent choisir leur combattant."}
              </p>
            )}
          </>
        ) : (
          <p role="status" className="text-silver">
            {me?.fighter ? "En attente du lancement par l'hôte…" : "Choisissez votre combattant."}
          </p>
        )}
        {error && error !== "network" && (
          <p role="alert" className="mt-2 text-sm text-[#ff8a7a]">
            {ERRORS[error]}
          </p>
        )}
      </div>

      <button type="button" className="btn-ghost justify-self-start" onClick={onLeave}>
        Quitter la salle
      </button>
    </div>
  );
}
