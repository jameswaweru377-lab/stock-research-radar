import { unstable_cache } from "next/cache";
import { marketSessionState, marketSessionTradingDate } from "../studio/market-session";
import { getAlpacaSnapshots, parseMarketSymbols } from "./alpaca";
import { getAlpacaMarketMovers, type MarketMover, type MarketMoversResult } from "./alpaca-movers";

/** Overnight trading is thin and the consolidated ranking has no overnight list, so also check the most active large companies. */
const LIQUID_NAMES:Array<[string,string,string]>=[["NVDA","NVIDIA Corporation","NASDAQ"],["AAPL","Apple Inc.","NASDAQ"],["MSFT","Microsoft Corporation","NASDAQ"],["GOOGL","Alphabet Inc.","NASDAQ"],["AMZN","Amazon.com, Inc.","NASDAQ"],["META","Meta Platforms, Inc.","NASDAQ"],["TSLA","Tesla, Inc.","NASDAQ"],["AMD","Advanced Micro Devices, Inc.","NASDAQ"],["AVGO","Broadcom Inc.","NASDAQ"],["NFLX","Netflix, Inc.","NASDAQ"],["PLTR","Palantir Technologies Inc.","NASDAQ"],["COIN","Coinbase Global, Inc.","NASDAQ"],["MSTR","Strategy Inc","NASDAQ"],["SMCI","Super Micro Computer, Inc.","NASDAQ"],["INTC","Intel Corporation","NASDAQ"],["MU","Micron Technology, Inc.","NASDAQ"],["BABA","Alibaba Group Holding Limited","NYSE"],["JPM","JPMorgan Chase & Co.","NYSE"]];
async function scanExtendedMovers(): Promise<MarketMoversResult> {
  const now = new Date();
  const session = marketSessionState(now);
  const ranking = await getAlpacaMarketMovers(now);
  const empty = { ...ranking, scope: "extended-candidates" as const, gainers: [], losers: [], commonStocks: undefined, lastUpdated: null };
  if (session === "closed" || session === "regular") {
    return { ...empty, status: "unavailable", reason: "No extended-hours session is open." };
  }
  const ranked = [...ranking.gainers, ...ranking.losers].filter(row => parseMarketSymbols(row.symbol) !== null).slice(0, 100);
  const have = new Set(ranked.map(row => row.symbol));
  const liquid: MarketMover[] = session === "overnight" ? LIQUID_NAMES.filter(([symbol]) => !have.has(symbol)).map(([symbol, name, exchange]) => ({
    symbol, name, exchange, price: 0, change: 0, percentChange: 0, volume: null, turnover: null, securityType: "common-stock" as const, splitAdjusted: false })) : [];
  const candidates = [...ranked, ...liquid];
  if (!ranked.length && !liquid.length) return { ...empty, status: "unavailable", reason: "Alpaca has not provided a recent candidate ranking." };

  const batches = [];
  for (let offset = 0; offset < candidates.length; offset += 30) {
    batches.push(getAlpacaSnapshots(candidates.slice(offset, offset + 30).map(row => row.symbol)));
  }
  const snapshots = Object.assign({}, ...(await Promise.allSettled(batches)).flatMap(result =>
    result.status === "fulfilled" ? [result.value] : [])) as Awaited<ReturnType<typeof getAlpacaSnapshots>>;
  const checkedAt = new Date();
  const sessionDate = marketSessionTradingDate(now);
  const verified = new Set([...ranking.commonStocks?.gainers ?? [], ...ranking.commonStocks?.losers ?? []].map(row => row.symbol));
  for (const row of liquid) verified.add(row.symbol);
  const rows: MarketMover[] = [];
  let asOf = 0;
  for (const candidate of candidates) {
    const q = Object.hasOwn(snapshots, candidate.symbol) ? snapshots[candidate.symbol] : undefined;
    const observed = new Date(q?.asOf ?? "");
    const age = checkedAt.valueOf() - observed.valueOf();
    const maxAge = q?.feed === "overnight" ? 5 * 60_000 : 20 * 60_000;
    if (!q || !q.previousClose || q.changePercent === null || !Number.isFinite(age) || age < 0 || age > maxAge ||
        marketSessionState(observed) !== session || marketSessionTradingDate(observed) !== sessionDate) continue;
    asOf = Math.max(asOf, observed.valueOf());
    rows.push({ ...candidate, price: q.price, change: q.price - q.previousClose, percentChange: q.changePercent,
      volume: null, turnover: null, providerRank: undefined, splitAdjusted: false,
      observationKind: q.priceKind, observationAt: q.asOf });
  }
  const gainers = rows.filter(row => row.percentChange > 0).sort((a, b) => b.percentChange-a.percentChange);
  const losers = rows.filter(row => row.percentChange < 0).sort((a, b) => a.percentChange-b.percentChange);
  return {
    ...empty, session, sessionDate, checkedAt: checkedAt.toISOString(),
    source: "Alpaca extended-hours snapshots of ranked candidates", scope: "extended-candidates",
    lastUpdated: asOf ? new Date(asOf).toISOString() : null, status: rows.length ? "ok" : "unavailable",
    reason: rows.length ? null : "No fresh extended-hours observations were available for ranked candidates.",
    gainers, losers,
    commonStocks: ranking.commonStocks?.status === "ready" ? {
      ...ranking.commonStocks, gainers: gainers.filter(row => verified.has(row.symbol)), losers: losers.filter(row => verified.has(row.symbol)),
    } : ranking.commonStocks,
  };
}

const cachedScan = unstable_cache(scanExtendedMovers, ["alpaca-extended-mover-candidates-v2"], { revalidate: 90 });
export async function getExtendedMovers() {
  const result = await cachedScan();
  const now = new Date();
  const age = now.valueOf() - Date.parse(result.lastUpdated ?? "");
  if (result.status === "ok" && (result.session !== marketSessionState(now) ||
      result.sessionDate !== marketSessionTradingDate(now) || !Number.isFinite(age) || age > 20 * 60_000)) {
    return { ...result, status: "unavailable" as const, gainers: [], losers: [], commonStocks: undefined,
      reason: "Waiting for observations in the current extended session." };
  }
  return result;
}
