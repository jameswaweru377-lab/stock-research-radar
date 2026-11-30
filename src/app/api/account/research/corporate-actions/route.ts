import { accessCookie, ownerFor, privateEnabled } from "../../../../../lib/private-session";
import { corporateActionsEnabled, getAlpacaCorporateActions } from "../../../../../lib/market/alpaca-corporate-actions";
import { researchSymbols } from "../../../../../lib/data/seed";
import { getActiveCandidate } from "../../../../../lib/studio/daily-research.server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" };
export async function GET(request: Request) {
  const url = new URL(request.url), symbol = url.searchParams.get("symbol") ?? "";
  const origin = request.headers.get("origin");
  const fail = (status: number) => Response.json({ status: "unavailable" }, { status, headers });
  if (!privateEnabled() || request.headers.get("sec-fetch-site") === "cross-site" || (origin && origin !== url.origin)) return fail(403);
  if ([...url.searchParams].length !== 1 || !/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol)) return fail(400);
  try {
    const token = request.headers.get("cookie")?.split(";").map(v => v.trim()).find(v => v.startsWith(accessCookie + "="))?.slice(accessCookie.length + 1);
    if (!await ownerFor(token)) return fail(401);
    if (!corporateActionsEnabled()) return Response.json({ status: "disabled", symbol, reason: "Private, opt-in corporate-action data is not enabled." }, { headers });
    if (!researchSymbols.some(s => s === symbol) && !await getActiveCandidate(symbol)) return fail(404);
    return Response.json(await getAlpacaCorporateActions(symbol), { headers });
  } catch { return fail(503); }
}
