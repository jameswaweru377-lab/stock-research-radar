import { accessCookie, ownerFor, privateEnabled } from "../../../../../lib/private-session";
import { readFoolFeed } from "../../../../../lib/studio/fool-rss";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function POST(request: Request) {
  const url = new URL(request.url);
  if (!privateEnabled() || request.headers.get("sec-fetch-site") === "cross-site" || request.headers.get("origin") !== url.origin || url.search)
    return Response.json({ status: "unavailable" }, { status: 403, headers });
  // Explicit owner-only opt-in after permission is confirmed. No provider call otherwise.
  if (process.env.RADAR_FOOL_RSS_ENABLED !== "true") return Response.json({ status: "disabled" }, { headers });
  try {
    const token = request.headers.get("cookie")?.split(";").map(v => v.trim()).find(v => v.startsWith(accessCookie + "="))?.slice(accessCookie.length + 1);
    if (!await ownerFor(token)) return Response.json({ status: "unavailable" }, { status: 401, headers });
    return Response.json(await readFoolFeed(), { headers });
  } catch { return Response.json({ status: "unavailable" }, { status: 503, headers }); }
}
