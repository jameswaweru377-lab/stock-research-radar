import { getDailyMarketDiscovery } from "../../../lib/studio/market-discovery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 240;
const headers = { "Cache-Control": "no-store, max-age=0" };

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const pageParam = params.get("page");
  if ([...params.keys()].some(key => key !== "page") || params.getAll("page").length > 1 || (pageParam !== null && !/^[1-9][0-9]{0,5}$/.test(pageParam))) {
    return Response.json({ status: "error", reason: "Only a cached result page may be selected." }, { status: 400, headers });
  }
  const result = await getDailyMarketDiscovery();
  const pageSize = 500;
  const totalRows = result.rows?.length ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
  const page = Math.min(Number(pageParam ?? 1), totalPages);
  const body = totalRows > pageSize || pageParam !== null
    ? {...result, rows: result.rows.slice((page - 1) * pageSize, page * pageSize), pagination: {page, pageSize, totalRows, totalPages}}
    : result;
  return Response.json(body, { status: result.status === "unavailable" ? 503 : 200, headers });
}
