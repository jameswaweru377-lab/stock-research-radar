import { buildDailyReport, validateDailyReport } from "@/lib/studio/daily-report";
import { getSavedStudioSnapshot } from "@/lib/studio/snapshot";
import { readStoredReport } from "@/lib/studio/daily-report-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 240;

/** Public, derived market metadata only. The restricted store credential never reaches the client. */
export async function GET(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  if (new URL(request.url).searchParams.get("mode") !== "on-demand") return Response.json(await readStoredReport(), { headers });
  try {
    const report = validateDailyReport(buildDailyReport(await getSavedStudioSnapshot()));
    return Response.json({ status: report ? "on-demand" : "unavailable", report }, { headers });
  } catch { return Response.json({ status: "unavailable", report: null }, { headers }); }
}
