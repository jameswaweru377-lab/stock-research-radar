import { researchSymbols } from "../../../../lib/data/seed";
import { getUniversePerformance } from "../../../../lib/studio/universe";

export const dynamic = "force-dynamic";
const bundleSymbols = [...researchSymbols, "SPY"];
const allowed = new Set<string>(bundleSymbols);
const headers = { "Cache-Control": "no-store, max-age=0" };

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const value = params.get("symbols") ?? "";
  const includeChart = params.get("chart") === "1";
  const raw = value.length <= 180 ? value.split(",") : [];
  const symbols = [...new Set(raw.map(symbol => symbol.trim().toUpperCase()))];
  if (!raw.length || raw.length > bundleSymbols.length || symbols.some(symbol => !allowed.has(symbol)) || (includeChart && symbols.length !== 1)) {
    return Response.json({ status: "error", reason: "Provide comma-separated symbols from the bundled research universe or SPY." }, { status: 400, headers });
  }
  // Share bounded, fixed-cohort history queries across overview, stock details and screener.
  const bundle = await getUniversePerformance(symbols, includeChart);
  const performance = Object.fromEntries(symbols.map(symbol => [symbol, bundle[symbol]]));
  return Response.json({
    status: symbols.some(symbol => bundle[symbol] && bundle[symbol].status !== "unavailable") ? "ok" : "unavailable",
    performance,
  }, { headers });
}
