import { cronAuthorized } from "../../../../lib/studio/daily-report-server";
import { getDailyMarketDiscovery } from "../../../../lib/studio/market-discovery";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 240;

export async function GET(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  if (!cronAuthorized(request.headers.get("authorization"))) return Response.json({ status: "unauthorized" }, { status: 401, headers });
  try {
    const result = await getDailyMarketDiscovery();
    const { sampled, aligned, unavailable } = result.coverage;
    return Response.json({ status: result.status, sampleDate: result.sampleDate, sampled, aligned, unavailable }, { status: result.status === "unavailable" ? 503 : 200, headers });
  } catch {
    return Response.json({ status: "unavailable" }, { status: 503, headers });
  }
}
