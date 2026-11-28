import { getSecDiscoveryCatalog, parseDiscoveryQuery, searchSecCatalog, type DiscoveryResponse } from "../../../lib/sec/discovery-catalog";
import { researchSymbols } from "../../../lib/data/seed";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;
const curatedSymbols = new Set<string>(researchSymbols);
const headers = { "Cache-Control": "no-store, max-age=0" };

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const query = parseDiscoveryQuery(params.get("q"));
  if (!query || params.getAll("q").length !== 1) {
    return Response.json({ status: "error", reason: "Search with 2 to 80 characters of a ticker or issuer name." } satisfies DiscoveryResponse, { status: 400, headers });
  }
  const result = await getSecDiscoveryCatalog();
  if (result.status !== "ok") return Response.json(result, { status: 503, headers });
  const { catalog } = result;
  const found = searchSecCatalog(catalog, query);
  const payload: DiscoveryResponse = {
    status: "ok", source: catalog.source, sourceUrl: catalog.sourceUrl, retrievedAt: catalog.retrievedAt,
    coverage: catalog.coverage, query, matches: found.matches,
    results: found.results.map(row => ({ ...row, curated: curatedSymbols.has(row.symbol) })),
  };
  return Response.json(payload, { headers });
}
