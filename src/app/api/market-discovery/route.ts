import { getDailyMarketDiscovery } from "../../../lib/studio/market-discovery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;
const headers = { "Cache-Control": "no-store, max-age=0" };

export async function GET(request: Request) {
  if (new URL(request.url).searchParams.size !== 0) return Response.json({ status: "error", reason: "This daily discovery screen uses a fixed sample. Query parameters are not supported." }, { status: 400, headers });
  const result = await getDailyMarketDiscovery();
  return Response.json(result, { status: result.status === "unavailable" ? 503 : 200, headers });
}
