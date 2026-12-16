import { parseMarketQuery } from "../studio/market-screener";
import { readListingScreen, readListingSymbols } from "./listing-snapshot.server";
import { knownBusiness } from "../business-color";
import { pricedPerShare } from "./sec-fundamentals";
import { marketMapGroups, type MarketMapData } from "./market-map";

/** The 30 largest companies we know, one block per company, from the saved daily listings. Two reads of our own snapshot,
 * no provider calls. Unknown names are left out because one wrong share count would swallow the whole map. */
export async function readMarketMap(): Promise<MarketMapData | null> {
  const largest = await readListingScreen(parseMarketQuery({ list: "large-cap", view: "valuation" }));
  const seen = new Set<string>(), symbols = (largest?.table.rows ?? []).filter(row => knownBusiness(row.symbol) && pricedPerShare(row.name) && !seen.has(row.cik || row.symbol) && seen.add(row.cik || row.symbol)).slice(0, 30).map(row => row.symbol);
  const saved = symbols.length ? await readListingSymbols(symbols) : null;
  const groups = saved ? marketMapGroups(saved.rows) : [];
  return saved && groups.length ? { session: saved.session, groups } : null;
}
