import { accessCookie, ownerFor, privateEnabled } from "../../../lib/private-session";
import { getExtendedMovers } from "../../../lib/market/extended-movers.server";
import { withMoverWindows } from "../../../lib/market/mover-windows.server";
import { getAlpacaMarketMovers } from "../../../lib/market/alpaca-movers";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store, max-age=0", "Pragma": "no-cache", "X-Content-Type-Options": "nosniff" };

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  const fail = (status: number) => Response.json({ status: "unavailable", reason: status === 401 ? "Sign in to view private market movers." : "Market movers request is not authorized." }, { status, headers });
  const extended = url.searchParams.get("session") === "extended";
  const windowView = url.searchParams.get("view") === "windows";
  const allowedQuery = ["", "?session=extended", "?view=windows", "?session=extended&view=windows"];
  if (!allowedQuery.includes(url.search) || !privateEnabled() || (site !== null && site !== "same-origin" && site !== "none") || (origin && origin !== url.origin)) return fail(403);
  try {
    const token = request.headers.get("cookie")?.split(";").map(value => value.trim()).find(value => value.startsWith(accessCookie + "="))?.slice(accessCookie.length + 1);
    if (!await ownerFor(token)) return fail(401);
    const result = await (extended ? getExtendedMovers() : getAlpacaMarketMovers());
    return Response.json(windowView ? await withMoverWindows(result).catch(() => result) : result, { status: result.status === "ok" ? 200 : 503, headers });
  } catch {
    return Response.json({ status: "unavailable", reason: "Live market-movers data is temporarily unavailable." }, { status: 503, headers });
  }
}
