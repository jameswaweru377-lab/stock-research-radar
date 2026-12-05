import { accessCookie, ownerFor, privateEnabled } from "../../../lib/private-session";
import { readMomentumSignals } from "../../../lib/market/momentum-store.server";
import { readMomentumScanStatus } from "../../../lib/market/momentum-scan-status.server";
import { readMomentumOutcomes } from "../../../lib/market/momentum-outcomes.server";
import { readResearchSummary } from "../../../lib/market/momentum-research.server";
import { marketSessionDate, marketSessionOpen } from "../../../lib/studio/market-session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store, max-age=0", "Pragma": "no-cache", "X-Content-Type-Options": "nosniff" };

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  const fail = (status: number, reason: string) => Response.json(
    { status: "unavailable", reason, sessionDate: null, signals: [], events: [] },
    { status, headers },
  );
  if (url.search || !privateEnabled() || (site !== null && site !== "same-origin" && site !== "none") || (origin && origin !== url.origin)) {
    return fail(403, "Momentum Radar request is not authorized.");
  }
  try {
    const cookies = request.headers.get("cookie")?.split(";").map(value => value.trim()).filter(value => value.startsWith(accessCookie + "=")) ?? [];
    const token = cookies.length === 1 ? cookies[0].slice(accessCookie.length + 1) : null;
    if (!await ownerFor(token)) return fail(401, "Sign in to view private Momentum Radar signals.");
    const now = new Date();
    const marketOpen = marketSessionOpen(now);
    const activeSessionDate = marketOpen ? marketSessionDate(now) : null;
    const [result, scanRead, outcomeRead, researchRead] = await Promise.all([readMomentumSignals(), readMomentumScanStatus(), readMomentumOutcomes(), readResearchSummary()]);
    // Do not present the prior session's signals as today's feed before today's first signal is stored.
    const feed = activeSessionDate && result.sessionDate !== activeSessionDate
      ? { ...result, sessionDate: activeSessionDate, signals: [], events: [] }
      : result;
    const scan = scanRead.scan;
    return Response.json({
      ...feed,
      scan,
      researchSummary: researchRead.rows,
      researchStatus: researchRead.status,
      outcomes: outcomeRead.outcomes,
      outcomeReadStatus: outcomeRead.status,
      scanStoreStatus: scanRead.status,
      scanOverdue: !!scan && marketOpen && now.valueOf() - Date.parse(scan.slot) > 35 * 60_000,
      marketOpen,
      refreshAfterSeconds: marketOpen ? 10 : 60,
    }, { status: result.status === "ready" ? 200 : 503, headers });
  } catch {
    return fail(503, "Persisted Momentum Radar signals are temporarily unavailable.");
  }
}
