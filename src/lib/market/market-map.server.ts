import { parseMarketQuery } from "../studio/market-screener";
import { readListingScreen, readListingSymbols } from "./listing-snapshot.server";
import { knownBusiness } from "../business-color";
import { pricedPerShare } from "./sec-fundamentals";
import { marketMapGroups, type MarketMapData } from "./market-map";

/** The 30 largest companies we know, one block per company, from the saved daily listings. Two reads of our own snapshot,
 * no provider calls. Unknown names are left out because one wrong share count would swallow the whole map. */
let memo: { at: number; value: Promise<MarketMapData | null> } | null = null;
const memoMs = 10 * 60_000;
/** The map only changes once per completed session, so one read serves every page load for ten minutes.
 * A failed or empty read is not kept, so the next load tries again. */
export function readMarketMap(now = Date.now()): Promise<MarketMapData | null> {
  if (memo && now - memo.at < memoMs) return memo.value;
  const value = loadMarketMap().then(map => { if (!map && memo?.value === value) memo = null; return map; }, () => { if (memo?.value === value) memo = null; return null; });
  memo = { at: now, value };
  return value;
}
export const resetMarketMapMemo = () => { memo = null; };

async function loadMarketMap(): Promise<MarketMapData | null> {
  const largest = await readListingScreen(parseMarketQuery({ list: "large-cap", view: "valuation" }));
  const seen = new Set<string>(), symbols = (largest?.table.rows ?? []).filter(row => knownBusiness(row.symbol) && pricedPerShare(row.name) && !seen.has(row.cik || row.symbol) && seen.add(row.cik || row.symbol)).slice(0, 30).map(row => row.symbol);
  const saved = symbols.length ? await readListingSymbols(symbols) : null;
  const groups = saved ? marketMapGroups(saved.rows) : [];
  return saved && groups.length ? { session: saved.session, groups } : null;
}
