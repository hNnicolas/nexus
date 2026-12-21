"use client";

import { useState } from "react";
import { useAuth } from "./auth-provider";

export function LogoutButton({ className = "" }: { className?: string }) {
  const { logout } = useAuth();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={async () => {
          setPending(true);
          setFailed(!(await logout()));
          setPending(false);
        }}
        className={`rounded-full border border-line px-4 py-2 text-sm text-ivory transition hover:border-silver disabled:opacity-60 ${className}`}
      >
        {pending ? "Déconnexion…" : "Se déconnecter"}
      </button>
      <p role="status" className="sr-only">
        {failed ? "La déconnexion a échoué, réessayez." : ""}
      </p>
    </>
  );
}
