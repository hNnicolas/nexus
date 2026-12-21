/** Adresse de l'API vue du serveur Next (rewrites et rendu serveur). Le navigateur passe toujours par /api. */
export const API_URL = process.env.API_URL ?? "http://127.0.0.1:3401";

export const API_BASE = "/api";

export interface ApiError {
  error: string;
  message: string;
  details?: Record<string, string[] | undefined>;
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; error: ApiError };

export const apiPost = <T>(path: string, body?: unknown) => apiRequest<T>("POST", path, body);

export async function apiRequest<T>(method: "POST" | "DELETE", path: string, body?: unknown): Promise<ApiResult<T>> {
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? {} : { "content-type": "application/json" },
      body: body === undefined ? null : JSON.stringify(body),
    });
    if (res.status === 204) return { ok: true, data: undefined as T };
    const json = (await res.json().catch(() => null)) as unknown;
    if (res.ok) return { ok: true, data: json as T };
    const error = (json as ApiError | null) ?? { error: "error", message: "" };
    return { ok: false, status: res.status, error };
  } catch {
    return { ok: false, status: 0, error: { error: "network", message: "" } };
  }
}
