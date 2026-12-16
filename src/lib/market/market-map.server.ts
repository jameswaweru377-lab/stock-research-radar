import { parseMarketQuery } from "../studio/market-screener";
import { readListingScreen, readListingSymbols } from "./listing-snapshot.server";
import { marketMapGroups, type MarketMapData } from "./market-map";

/** The 30 largest US companies from the saved daily listings. Two reads of our own snapshot, no provider calls. */
export async function readMarketMap(): Promise<MarketMapData | null> {
  const largest = await readListingScreen(parseMarketQuery({ list: "large-cap", view: "valuation" }));
  const symbols = largest?.table.rows.slice(0, 30).map(row => row.symbol) ?? [];
  const saved = symbols.length ? await readListingSymbols(symbols) : null;
  const groups = saved ? marketMapGroups(saved.rows) : [];
  return saved && groups.length ? { session: saved.session, groups } : null;
}
