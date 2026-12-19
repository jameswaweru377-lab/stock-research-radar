import { accessCookie, ownerFor, privateEnabled } from "@/lib/private-session";
import { fetchSplitHistory, type SplitHistory } from "../../../../lib/market/split-history";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const fail = (reason: string, status: number) => Response.json({ status: "unavailable", reason, splits: [] }, { status, headers });

// Splits change a few times a decade, so a good answer is kept for 12 hours per running server.
const saved = new Map<string, { until: number; value: SplitHistory }>();
async function cached(symbol: string): Promise<SplitHistory> {
  const hit = saved.get(symbol);
  if (hit && hit.until > Date.now()) return hit.value;
  const value = await fetchSplitHistory(symbol);
  saved.delete(symbol);
  saved.set(symbol, { until: Date.now() + (value.status === "unavailable" ? 10 : 720) * 60_000, value });
  if (saved.size > 200) saved.delete(saved.keys().next().value!);
  return value;
}

export async function GET(request: Request) {
  const url = new URL(request.url), site = request.headers.get("sec-fetch-site"), origin = request.headers.get("origin");
  if (!privateEnabled() || (site !== null && site !== "same-origin" && site !== "none") || (origin && origin !== url.origin)) return fail("Not authorized.", 403);
  const symbol = url.searchParams.get("symbol") ?? "";
  if ([...url.searchParams].length !== 1 || !/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol)) return fail("Invalid symbol.", 400);
  const cookies = request.headers.get("cookie")?.split(";").map(v => v.trim()).filter(v => v.startsWith(accessCookie + "=")) ?? [];
  const token = cookies.length === 1 ? cookies[0].slice(accessCookie.length + 1) : null;
  try {
    if (!token || !await ownerFor(token)) return fail("Sign in to continue.", 401);
    return Response.json(await cached(symbol), { headers });
  } catch { return fail("Split records could not be read.", 503); }
}
