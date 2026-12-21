"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useId, useRef, useState } from "react";
import type { PlayerProfile } from "@nexus/shared-types";
import { apiPost } from "@/lib/api";
import { useAuth } from "./auth-provider";

type Mode = "login" | "register";
type Field = "email" | "password" | "displayName";
type Errors = Partial<Record<Field | "_form", string>>;

/** Redirection interne uniquement : un paramètre `next` ne peut pas envoyer vers un autre site. */
function safeNext(raw: string | null): string {
  return raw && raw.startsWith("/") && !raw.startsWith("//") && !raw.startsWith("/\\") ? raw : "/games";
}

const FALLBACK: Record<number, string> = {
  0: "Le serveur est injoignable. Vérifiez votre connexion puis réessayez.",
  429: "Trop de tentatives. Patientez une minute avant de réessayer.",
};

export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const { setProfile } = useAuth();
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);
  const summaryRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const register = mode === "register";

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<Field, string>;
    setPending(true);
    setErrors({});
    const res = await apiPost<{ profile: PlayerProfile }>(register ? "/auth/register" : "/auth/login", data);
    if (res.ok) {
      setProfile(res.data.profile);
      router.push(next);
      return;
    }
    const fieldErrors: Errors = {};
    for (const [key, messages] of Object.entries(res.error.details ?? {})) {
      if (messages?.[0]) fieldErrors[key as Field] = messages[0];
    }
    fieldErrors._form =
      FALLBACK[res.status] ??
      (res.status === 400 || res.status === 409 ? "Certains champs sont à corriger." : res.error.message || "Une erreur est survenue, réessayez.");
    setErrors(fieldErrors);
    setPending(false);
    requestAnimationFrame(() => summaryRef.current?.focus());
  };

  const field = (name: Field, label: string, props: React.InputHTMLAttributes<HTMLInputElement>, hint?: string) => {
    const error = errors[name];
    const describedBy = [hint && `${id}-${name}-hint`, error && `${id}-${name}-error`].filter(Boolean).join(" ") || undefined;
    return (
      <div>
        <label htmlFor={`${id}-${name}`} className="block text-sm font-medium">
          {label}
        </label>
        {hint && (
          <p id={`${id}-${name}-hint`} className="mt-1 text-xs text-silver">
            {hint}
          </p>
        )}
        <input
          id={`${id}-${name}`}
          name={name}
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className="mt-2 w-full rounded-xl border border-line bg-void px-4 py-3 text-ivory placeholder:text-silver/60 focus:border-cyan focus:outline-none aria-invalid:border-[#ff8a7a]"
          {...props}
        />
        {error && (
          <p id={`${id}-${name}-error`} className="mt-2 text-sm text-[#ff8a7a]">
            {error}
          </p>
        )}
      </div>
    );
  };

  return (
    <form onSubmit={onSubmit} className="mt-8 space-y-5" aria-describedby={errors._form ? `${id}-summary` : undefined}>
      <div ref={summaryRef} tabIndex={-1} id={`${id}-summary`} role="alert" className="focus:outline-none">
        {errors._form && <p className="rounded-xl border border-[#ff8a7a]/50 bg-[#ff8a7a]/10 px-4 py-3 text-sm">{errors._form}</p>}
      </div>
      {register &&
        field("displayName", "Pseudo", { autoComplete: "nickname", minLength: 3, maxLength: 24 }, "Affiché au classement. 3 à 24 caractères.")}
      {field("email", "Adresse e-mail", { type: "email", autoComplete: "email", inputMode: "email", maxLength: 254 })}
      {field(
        "password",
        "Mot de passe",
        { type: "password", autoComplete: register ? "new-password" : "current-password", minLength: register ? 10 : 1, maxLength: 128 },
        register ? "10 caractères minimum." : undefined,
      )}
      <button type="submit" className="btn-primary w-full disabled:opacity-60" disabled={pending}>
        {pending ? (register ? "Création du compte…" : "Connexion…") : register ? "Créer mon compte" : "Se connecter"}
      </button>
      {register && (
        <p className="text-xs text-silver">
          Votre adresse e-mail sert uniquement à vous connecter ; votre pseudo est public.{" "}
          <Link href="/privacy" className="text-ivory underline underline-offset-4 hover:text-cyan">
            Confidentialité
          </Link>
        </p>
      )}
      <p className="text-center text-sm text-silver">
        {register ? "Déjà un compte ? " : "Pas encore de compte ? "}
        <Link
          href={`${register ? "/login" : "/register"}${next !== "/games" ? `?next=${encodeURIComponent(next)}` : ""}`}
          className="text-ivory underline underline-offset-4 hover:text-cyan"
        >
          {register ? "Se connecter" : "Créer un compte"}
        </Link>
      </p>
    </form>
  );
}
