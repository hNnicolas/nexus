"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { xpForLevel } from "@nexus/game-sdk";
import type { PlayerProfile, RunSummary } from "@nexus/shared-types";
import { GAMES, RANKED_TRACKS } from "@/content/games";
import { API_BASE, apiRequest } from "@/lib/api";
import { AccountSettings } from "./account-settings";
import { LogoutButton } from "./logout-button";
import { useAuth } from "./auth-provider";

const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" });

function trackLabel(run: RunSummary): string {
  const game = GAMES.find((g) => g.slug === run.game)?.title ?? run.game;
  const track = RANKED_TRACKS[run.game]?.find((t) => t.track === run.track)?.label ?? run.track;
  return `${game} · ${track}`;
}

export function AccountView() {
  const { state, clear } = useAuth();
  const router = useRouter();
  const [deleted, setDeleted] = useState(false);

  useEffect(() => {
    if (state.status === "guest" && !deleted) router.replace("/login?next=/account");
  }, [state.status, deleted, router]);

  if (deleted) {
    return (
      <div role="status" className="mt-8 rounded-3xl border border-line bg-coal p-7">
        <p className="font-display text-3xl">Votre compte a été supprimé.</p>
        <p className="mt-3 text-silver">Votre profil, vos sessions et vos parties ont été effacés, classement compris.</p>
        <Link href="/" className="btn-primary mt-6">Retour à l&apos;accueil</Link>
      </div>
    );
  }
  if (state.status === "offline") {
    return <p className="mt-8 text-silver">Le serveur est injoignable : votre compte ne peut pas être affiché pour le moment.</p>;
  }
  if (state.status !== "authenticated") {
    return <p role="status" className="mt-8 text-silver">Chargement de votre compte…</p>;
  }

  return (
    <div className="mt-10 space-y-8">
      <ProfileCard profile={state.profile} />
      <History />
      <AccountSettings profile={state.profile} />
      <DataSection
        onDeleted={() => {
          setDeleted(true);
          clear();
        }}
      />
    </div>
  );
}

function ProfileCard({ profile }: { profile: PlayerProfile }) {
  const floor = xpForLevel(profile.level);
  const next = xpForLevel(profile.level + 1);
  const progress = (profile.xp - floor) / (next - floor);
  return (
    <section aria-labelledby="profile-title" className="rounded-3xl border border-line bg-coal p-6 sm:p-8">
      <h2 id="profile-title" className="font-display text-3xl">{profile.displayName}</h2>
      <p className="mt-2 text-silver">
        Niveau {profile.level} · {profile.xp} XP
      </p>
      <div
        role="progressbar"
        aria-label={`Progression vers le niveau ${profile.level + 1}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress * 100)}
        aria-valuetext={`${profile.xp - floor} XP sur ${next - floor}`}
        className="mt-5 h-2 overflow-hidden rounded-full bg-slate"
      >
        <div className="h-full rounded-full bg-gradient-to-r from-cyan to-violet" style={{ width: `${progress * 100}%` }} />
      </div>
      <p className="mt-2 text-xs text-silver">
        {next - profile.xp} XP avant le niveau {profile.level + 1}
      </p>
      <LogoutButton className="mt-6" />
    </section>
  );
}

type Load = { status: "loading" } | { status: "error" } | { status: "ready"; runs: RunSummary[] };

function History() {
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${API_BASE}/me/runs?limit=20`, { credentials: "same-origin", signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        setLoad({ status: "ready", runs: ((await res.json()) as { runs: RunSummary[] }).runs });
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoad({ status: "error" });
      });
    return () => controller.abort();
  }, [attempt]);

  return (
    <section aria-labelledby="history-title" aria-busy={load.status === "loading"} className="rounded-3xl border border-line bg-coal p-6 sm:p-8">
      <h2 id="history-title" className="font-display text-3xl">Parties classées</h2>
      {load.status === "loading" && (
        <div className="mt-6 space-y-3" aria-hidden="true">
          {[0, 1, 2].map((i) => <div key={i} className="h-5 animate-pulse rounded bg-slate" />)}
        </div>
      )}
      {load.status === "error" && (
        <div className="mt-6 flex flex-wrap items-center gap-3 text-sm text-silver">
          <p>L&apos;historique est momentanément indisponible.</p>
          <button
            type="button"
            onClick={() => {
              setLoad({ status: "loading" });
              setAttempt((a) => a + 1);
            }}
            className="rounded-full border border-line px-4 py-1.5 text-ivory hover:border-silver"
          >
            Réessayer
          </button>
        </div>
      )}
      {load.status === "ready" && load.runs.length === 0 && (
        <p className="mt-6 text-sm text-silver">
          Aucune partie classée pour l&apos;instant.{" "}
          <Link href="/games/mini-golf-world/play" className="text-ivory underline underline-offset-4 hover:text-cyan">
            Jouer à Mini Golf World
          </Link>
        </p>
      )}
      {load.status === "ready" && load.runs.length > 0 && (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[32rem] text-sm">
            <caption className="sr-only">Vos {load.runs.length} dernières parties classées</caption>
            <thead>
              <tr className="text-left text-silver">
                <th scope="col" className="py-2 pr-3 font-normal">Date</th>
                <th scope="col" className="py-2 pr-3 font-normal">Parcours</th>
                <th scope="col" className="py-2 pr-3 text-right font-normal">Score</th>
                <th scope="col" className="py-2 pr-3 font-normal">Statut</th>
                <th scope="col" className="py-2 text-right font-normal">XP</th>
              </tr>
            </thead>
            <tbody>
              {load.runs.map((r) => (
                <tr key={r.id} className="border-t border-line">
                  <td className="py-2.5 pr-3 text-silver">
                    {r.finishedAt && <time dateTime={r.finishedAt}>{dateFormat.format(new Date(r.finishedAt))}</time>}
                  </td>
                  <td className="py-2.5 pr-3">{trackLabel(r)}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{r.score ?? "—"}</td>
                  <td className="py-2.5 pr-3">
                    {r.status === "verified" ? (
                      <span className="text-cyan">Validée{r.personalBest ? " · record" : ""}</span>
                    ) : (
                      <span className="text-[#ff8a7a]">Rejetée</span>
                    )}
                  </td>
                  <td className="py-2.5 text-right tabular-nums">{r.xpGained ? `+${r.xpGained}` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function DataSection({ onDeleted }: { onDeleted(): void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useId();

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get("password") ?? "");
    setPending(true);
    setError(null);
    const res = await apiRequest("DELETE", "/me", { password });
    setPending(false);
    if (res.ok) {
      dialogRef.current?.close();
      onDeleted();
      return;
    }
    setError(
      res.status === 403
        ? "Mot de passe incorrect."
        : res.status === 429
          ? "Trop de tentatives. Patientez une minute avant de réessayer."
          : "La suppression a échoué. Réessayez dans un instant.",
    );
  };

  return (
    <section aria-labelledby="data-title" className="rounded-3xl border border-line bg-coal p-6 sm:p-8">
      <h2 id="data-title" className="font-display text-3xl">Vos données</h2>
      <p className="mt-2 text-sm text-silver">
        Ce que NEXUS conserve et pourquoi est décrit dans la{" "}
        <Link href="/privacy" className="text-ivory underline underline-offset-4 hover:text-cyan">politique de confidentialité</Link>.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <a href={`${API_BASE}/me/export`} download="nexus-mes-donnees.json" className="btn-ghost">
          Télécharger mes données (JSON)
        </a>
        <button
          type="button"
          className="btn border border-[#ff8a7a]/60 text-[#ff8a7a] hover:bg-[#ff8a7a]/10"
          onClick={() => {
            setError(null);
            dialogRef.current?.showModal();
          }}
        >
          Supprimer mon compte
        </button>
      </div>

      <dialog
        ref={dialogRef}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-desc`}
        className="m-auto w-[min(30rem,calc(100%-2rem))] rounded-3xl border border-line bg-coal p-7 text-ivory backdrop:bg-void/70 backdrop:backdrop-blur-sm"
      >
        <h2 id={`${id}-title`} className="font-display text-3xl">Supprimer votre compte ?</h2>
        <p id={`${id}-desc`} className="mt-3 text-sm text-silver">
          Votre profil, votre progression, vos parties et vos places au classement seront effacés définitivement. Cette action est
          irréversible.
        </p>
        <form onSubmit={onSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor={`${id}-password`} className="block text-sm font-medium">Confirmez avec votre mot de passe</label>
            <input
              id={`${id}-password`}
              name="password"
              type="password"
              required
              autoComplete="current-password"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-error` : undefined}
              className="mt-2 w-full rounded-xl border border-line bg-void px-4 py-3 text-ivory focus:border-cyan focus:outline-none aria-invalid:border-[#ff8a7a]"
            />
            <p id={`${id}-error`} role="alert" className="mt-2 text-sm text-[#ff8a7a] empty:hidden">
              {error ?? ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={pending} className="btn bg-[#ff8a7a] text-void hover:bg-[#ffa597] disabled:opacity-60">
              {pending ? "Suppression…" : "Supprimer définitivement"}
            </button>
            <button type="button" className="btn-ghost" onClick={() => dialogRef.current?.close()}>
              Annuler
            </button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
