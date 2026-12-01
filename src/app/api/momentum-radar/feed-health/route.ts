import { accessCookie, ownerFor, privateEnabled } from "../../../../../lib/private-session";
import { getAlpacaFeedHealth } from "../../../../../lib/market/alpaca-feed-health.server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store, max-age=0", "Pragma": "no-cache", "X-Content-Type-Options": "nosniff" };

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  const fail = (status: number, reason: string) => Response.json({ status: "unavailable", reason }, { status, headers });
  if (url.search || !privateEnabled() || (site !== null && site !== "same-origin" && site !== "none") || (origin && origin !== url.origin)) {
    return fail(403, "Feed diagnostic request is not authorized.");
  }
  try {
    const cookies = request.headers.get("cookie")?.split(";").map(value => value.trim()).filter(value => value.startsWith(accessCookie + "=")) ?? [];
    const token = cookies.length === 1 ? cookies[0].slice(accessCookie.length + 1) : null;
    if (!await ownerFor(token)) return fail(401, "Sign in to check the private market-data connection.");
    return Response.json(await getAlpacaFeedHealth(), { status: 200, headers });
  } catch {
    return fail(503, "Market-data diagnostic is temporarily unavailable.");
  }
}
