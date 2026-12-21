import { getEmbeddedApi } from "@nexus/api/embedded";

/**
 * L'API s'exécute dans le même processus que le site : même origine pour le cookie de session (HTTP-only, SameSite),
 * aucun saut réseau supplémentaire, et l'IP réelle du joueur pour le rate limit.
 */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const REQUEST_HEADERS = ["accept", "authorization", "content-type", "cookie", "host", "origin", "user-agent"];
const RESPONSE_HEADERS = ["cache-control", "content-disposition", "content-type", "retry-after", "x-ratelimit-limit", "x-ratelimit-remaining", "x-ratelimit-reset"];
const MAX_BODY = 64 * 1024;
type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** Sur Vercel, X-Forwarded-For est réécrit par la plateforme : on peut s'y fier. Ailleurs il est falsifiable. */
function clientIp(req: Request): string {
  if (!process.env.VERCEL) return "127.0.0.1";
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";
}

async function handle(req: Request, { params }: { params: Promise<{ path: string[] }> }): Promise<Response> {
  const { path } = await params;
  if (path.some((s) => s === "." || s === "..")) return new Response(null, { status: 400 });

  const headers: Record<string, string> = {};
  for (const name of REQUEST_HEADERS) {
    const value = req.headers.get(name);
    if (value) headers[name] = value;
  }
  const body = req.method === "GET" || req.method === "HEAD" ? undefined : Buffer.from(await req.arrayBuffer());
  if (body && body.byteLength > MAX_BODY) return new Response(null, { status: 413 });

  let app;
  try {
    app = await getEmbeddedApi();
  } catch (err) {
    console.error(err);
    return Response.json({ error: "api_unavailable", message: "Le service est momentanément indisponible." }, { status: 503 });
  }

  const res = await app.inject({
    method: req.method as Method,
    url: `/${path.map(encodeURIComponent).join("/")}${new URL(req.url).search}`,
    headers,
    remoteAddress: clientIp(req),
    ...(body?.byteLength ? { payload: body } : {}),
  });

  const out = new Headers();
  for (const name of RESPONSE_HEADERS) {
    const value = res.headers[name];
    if (value !== undefined) out.set(name, String(value));
  }
  const cookies = res.headers["set-cookie"];
  for (const cookie of Array.isArray(cookies) ? cookies : cookies ? [String(cookies)] : []) out.append("set-cookie", cookie);
  return new Response(res.statusCode === 204 ? null : new Uint8Array(res.rawPayload), { status: res.statusCode, headers: out });
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
