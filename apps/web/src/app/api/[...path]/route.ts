import { API_URL } from "@/lib/api";

/**
 * Relais vers l'API, sous la même origine que le site : le cookie de session reste HTTP-only et SameSite, sans CORS.
 * Un route handler plutôt qu'un rewrite : l'adresse de l'API se lit à l'exécution, un même build sert tous les environnements.
 */
export const dynamic = "force-dynamic";

const REQUEST_HEADERS = ["accept", "content-type", "cookie", "origin", "user-agent", "x-forwarded-for"];
const RESPONSE_HEADERS = ["cache-control", "content-disposition", "content-type", "retry-after", "x-ratelimit-limit", "x-ratelimit-remaining", "x-ratelimit-reset"];
const MAX_BODY = 64 * 1024;

async function proxy(req: Request, { params }: { params: Promise<{ path: string[] }> }): Promise<Response> {
  const { path } = await params;
  if (path.some((s) => s === "." || s === "..")) return new Response(null, { status: 400 });

  const headers = new Headers();
  for (const name of REQUEST_HEADERS) {
    const value = req.headers.get(name);
    if (value) headers.set(name, value);
  }
  const body = req.method === "GET" || req.method === "HEAD" ? undefined : await req.arrayBuffer();
  if (body && body.byteLength > MAX_BODY) return new Response(null, { status: 413 });

  let upstream: Response;
  try {
    upstream = await fetch(`${API_URL}/${path.map(encodeURIComponent).join("/")}${new URL(req.url).search}`, {
      method: req.method,
      headers,
      body: body ?? null,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return Response.json({ error: "api_unreachable", message: "Le serveur est injoignable." }, { status: 502 });
  }

  const out = new Headers();
  for (const name of RESPONSE_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) out.set(name, value);
  }
  for (const cookie of upstream.headers.getSetCookie()) out.append("set-cookie", cookie);
  return new Response(upstream.body, { status: upstream.status, headers: out });
}

export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE };
