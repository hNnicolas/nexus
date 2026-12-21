"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { PlayerProfile } from "@nexus/shared-types";
import { API_BASE, apiPost } from "@/lib/api";

/** "offline" : l'API ne répond pas ; le site reste utilisable en mode invité. */
export type AuthState =
  | { status: "loading" }
  | { status: "guest" }
  | { status: "offline" }
  | { status: "authenticated"; profile: PlayerProfile };

interface AuthContextValue {
  state: AuthState;
  setProfile(profile: PlayerProfile): void;
  logout(): Promise<boolean>;
  /** Après suppression du compte : la session n'existe plus côté serveur. */
  clear(): void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${API_BASE}/auth/me`, { credentials: "same-origin", signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) return setState({ status: "offline" });
        const { profile } = (await res.json()) as { profile: PlayerProfile | null };
        setState(profile ? { status: "authenticated", profile } : { status: "guest" });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ status: "offline" });
      });
    return () => controller.abort();
  }, []);

  const setProfile = useCallback((profile: PlayerProfile) => setState({ status: "authenticated", profile }), []);
  const logout = useCallback(async () => {
    const res = await apiPost("/auth/logout");
    if (res.ok) setState({ status: "guest" });
    return res.ok;
  }, []);

  const clear = useCallback(() => setState({ status: "guest" }), []);
  const value = useMemo(() => ({ state, setProfile, logout, clear }), [state, setProfile, logout, clear]);
  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth doit être utilisé sous <AuthProvider>.");
  return ctx;
}
