import { unstable_cache } from "next/cache";
import { researchProfiles, researchSymbols } from "@/lib/data/seed";
import { sharedSecLimiterConfigured } from "@/lib/sec/shared-limiter";
import { collectBoundedEvidence } from "./fundamental-batch";
import { getFundamentalEvidence } from "./fundamentals";
import { getUniversePerformance, getUniverseNews } from "./universe";
import { deriveCompanyResearch, deriveMarketResearch, deriveStudioSnapshot, unavailableFundamentals, unavailablePerformance } from "./snapshot-logic";
import type { FundamentalEvidence, NewsEvidence, StudioSnapshot } from "./types";

const symbols = [...researchSymbols, "SPY"];
const noNews: NewsEvidence = { status: "unavailable", source: "Alpaca News", retrievedAt: null, reason: "News feed unavailable.", items: [] };
const cachedFundamentals = unstable_cache(getFundamentalEvidence, ["studio-fundamentals-v2"], { revalidate: 3600 });
async function buildSnapshot(): Promise<StudioSnapshot> {
  const [history, news] = await Promise.all([
    getUniversePerformance(symbols).catch(() => ({} as Awaited<ReturnType<typeof getUniversePerformance>>)),
    getUniverseNews().catch(() => noNews),
  ]);
  const performance = (symbol: string) => history[symbol] ?? unavailablePerformance(symbol, "Comparable completed-session history is unavailable.");
  const market = deriveMarketResearch(performance("SPY"), researchSymbols.map(performance));
  const configured=sharedSecLimiterConfigured();
  const fundamentals = configured ? await collectBoundedEvidence(researchSymbols,3,38_000,async symbol=>{
    const p=performance(symbol);
    const price=p.status==="ok"&&Number.isFinite(p.latestClose)?p.latestClose:null;
    return (process.env.NODE_ENV==="test"?getFundamentalEvidence:cachedFundamentals)(symbol,price);
  }):new Map<string,FundamentalEvidence>();
  const now = new Date();
  return deriveStudioSnapshot(market, researchProfiles.map(profile => deriveCompanyResearch(profile,performance(profile.symbol),fundamentals.get(profile.symbol) ?? unavailableFundamentals(profile.symbol,configured ? "Financial evidence did not complete within the bounded refresh; check individual filings or the next refresh." : "Automatic SEC research is not configured; individual filings remain available on company pages."),news,market,now)),news,now);
}
const cachedSnapshot = unstable_cache(buildSnapshot, ["studio-snapshot-v4"], { revalidate: 180 });
let pending: Promise<StudioSnapshot> | undefined;
export async function getStudioSnapshot(): Promise<StudioSnapshot> {
  if (!pending) pending = (process.env.NODE_ENV === "test" ? buildSnapshot() : cachedSnapshot()).finally(() => { pending = undefined; });
  const result = await pending;
  const now = new Date();
  if (now.getTime() - Date.parse(result.generatedAt) > 15*60*1000 || (result.news.status === "ok" && (!result.news.retrievedAt || now.getTime() - Date.parse(result.news.retrievedAt) > 15*60*1000))) {
    const staleNews = {...result.news,status:"unavailable" as const,reason:"Cached news is stale; rankings withheld until a fresh check."};
    return deriveStudioSnapshot(result.market,result.companies.map(company=>deriveCompanyResearch(company,company.performance,company.fundamentals,staleNews,result.market,now)),staleNews,new Date(result.generatedAt));
  }
  return result;
}
