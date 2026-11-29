import { cronAuthorized, dailyReportConfig, readStoredReport, runDailyReportCron } from "@/lib/studio/daily-report-server";
import { captureScoreArchive } from "@/lib/studio/score-validation";
import { writeScoreDay } from "@/lib/studio/score-archive-server";
import { getStudioSnapshot } from "@/lib/studio/snapshot";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 240;

export async function GET(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  if (!cronAuthorized(request.headers.get("authorization"))) return Response.json({ status: "unauthorized" }, { status: 401, headers });
  const config = dailyReportConfig();
  if (!config || config.token === process.env.CRON_SECRET) return Response.json({ status: "unavailable", reason: "Daily report storage not configured." }, { status: 503, headers });
  const result = await runDailyReportCron({ getSnapshot: getStudioSnapshot, read: () => readStoredReport(config), write: (report,snapshot) => writeScoreDay(report,captureScoreArchive(snapshot,new Date(),"durable-v2.2"),config) });
  return Response.json(result, { status: result.status === "unavailable" ? 503 : 200, headers });
}
