"use client";

import { useId, useState } from "react";
import type { PlayerProfile } from "@nexus/shared-types";
import { apiRequest, type ApiResult } from "@/lib/api";
import { useAuth } from "./auth-provider";

type Status = { kind: "idle" } | { kind: "pending" } | { kind: "done"; message: string } | { kind: "error"; message: string; field?: string };

const FALLBACK: Record<number, string> = {
  0: "Le serveur est injoignable. Réessayez dans un instant.",
  429: "Trop de tentatives. Patientez une minute.",
};

function failure(res: Extract<ApiResult<unknown>, { ok: false }>): Status {
  const [field, messages] = Object.entries(res.error.details ?? {}).find(([, m]) => m?.[0]) ?? [];
  return { kind: "error", message: FALLBACK[res.status] ?? messages?.[0] ?? (res.error.message || "Une erreur est survenue."), ...(field ? { field } : {}) };
}

function Field({ id, label, error, hint, ...props }: { id: string; label: string; error?: string | undefined; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">{label}</label>
      {hint && <p id={`${id}-hint`} className="mt-1 text-xs text-silver">{hint}</p>}
      <input
        id={id}
        required
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className="mt-2 w-full rounded-xl border border-line bg-void px-4 py-3 text-ivory focus:border-cyan focus:outline-none aria-invalid:border-[#ff8a7a]"
        {...props}
      />
      {error && <p id={`${id}-error`} className="mt-2 text-sm text-[#ff8a7a]">{error}</p>}
    </div>
  );
}

function Feedback({ status }: { status: Status }) {
  return (
    <>
      <p role="status" className="text-sm text-cyan empty:hidden">{status.kind === "done" ? status.message : ""}</p>
      <p role="alert" className="text-sm text-[#ff8a7a] empty:hidden">{status.kind === "error" && !status.field ? status.message : ""}</p>
    </>
  );
}

export function AccountSettings({ profile }: { profile: PlayerProfile }) {
  const { setProfile } = useAuth();
  const id = useId();
  const [nameStatus, setNameStatus] = useState<Status>({ kind: "idle" });
  const [passwordStatus, setPasswordStatus] = useState<Status>({ kind: "idle" });
  const [sessionsStatus, setSessionsStatus] = useState<Status>({ kind: "idle" });

  const fieldError = (status: Status, field: string) => (status.kind === "error" && status.field === field ? status.message : undefined);

  return (
    <section aria-labelledby={`${id}-title`} className="rounded-3xl border border-line bg-coal p-6 sm:p-8">
      <h2 id={`${id}-title`} className="font-display text-3xl">Paramètres</h2>

      <form
        className="mt-6 space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const displayName = String(new FormData(e.currentTarget).get("displayName") ?? "");
          setNameStatus({ kind: "pending" });
          const res = await apiRequest<{ profile: PlayerProfile }>("PATCH", "/me", { displayName });
          if (!res.ok) return setNameStatus(failure(res));
          setProfile(res.data.profile);
          setNameStatus({ kind: "done", message: "Pseudo mis à jour." });
        }}
      >
        <h3 className="text-lg font-medium">Pseudo</h3>
        <Field
          id={`${id}-name`}
          name="displayName"
          label="Pseudo affiché au classement"
          hint="3 à 24 caractères."
          defaultValue={profile.displayName}
          autoComplete="nickname"
          minLength={3}
          maxLength={24}
          error={fieldError(nameStatus, "displayName")}
        />
        <button type="submit" className="btn-ghost disabled:opacity-60" disabled={nameStatus.kind === "pending"}>
          {nameStatus.kind === "pending" ? "Enregistrement…" : "Changer de pseudo"}
        </button>
        <Feedback status={nameStatus} />
      </form>

      <form
        className="mt-10 space-y-3 border-t border-line pt-8"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const data = Object.fromEntries(new FormData(form)) as Record<string, string>;
          setPasswordStatus({ kind: "pending" });
          const res = await apiRequest("POST", "/me/password", data);
          if (!res.ok) return setPasswordStatus(failure(res));
          form.reset();
          setPasswordStatus({ kind: "done", message: "Mot de passe changé. Vos autres appareils ont été déconnectés." });
        }}
      >
        <h3 className="text-lg font-medium">Mot de passe</h3>
        <Field
          id={`${id}-current`}
          name="currentPassword"
          type="password"
          label="Mot de passe actuel"
          autoComplete="current-password"
          maxLength={128}
          error={fieldError(passwordStatus, "currentPassword")}
        />
        <Field
          id={`${id}-new`}
          name="newPassword"
          type="password"
          label="Nouveau mot de passe"
          hint="10 caractères minimum. Vos autres appareils seront déconnectés."
          autoComplete="new-password"
          minLength={10}
          maxLength={128}
          error={fieldError(passwordStatus, "newPassword")}
        />
        <button type="submit" className="btn-ghost disabled:opacity-60" disabled={passwordStatus.kind === "pending"}>
          {passwordStatus.kind === "pending" ? "Enregistrement…" : "Changer de mot de passe"}
        </button>
        <Feedback status={passwordStatus} />
      </form>

      <div className="mt-10 space-y-3 border-t border-line pt-8">
        <h3 className="text-lg font-medium">Appareils</h3>
        <p className="text-sm text-silver">Fermez les sessions ouvertes ailleurs, par exemple sur un ordinateur partagé.</p>
        <button
          type="button"
          className="btn-ghost disabled:opacity-60"
          disabled={sessionsStatus.kind === "pending"}
          onClick={async () => {
            setSessionsStatus({ kind: "pending" });
            const res = await apiRequest<{ revoked: number }>("POST", "/me/sessions/revoke-others");
            if (!res.ok) return setSessionsStatus(failure(res));
            const n = res.data.revoked;
            setSessionsStatus({
              kind: "done",
              message: n === 0 ? "Aucune autre session n'était ouverte." : `${n} autre${n > 1 ? "s" : ""} session${n > 1 ? "s" : ""} fermée${n > 1 ? "s" : ""}.`,
            });
          }}
        >
          {sessionsStatus.kind === "pending" ? "Déconnexion…" : "Déconnecter les autres appareils"}
        </button>
        <Feedback status={sessionsStatus} />
      </div>
    </section>
  );
}
