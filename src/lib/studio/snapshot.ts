import { archiveBucket } from "./score-archive-r2";
import { readLatest, saveLatest, savedIsFresh } from "./studio-latest";
import { readLuna } from "./luna-server";
import { enrichVerifiedPeers } from "./verified-peer-server";
import { unstable_cache } from "next/cache";
import { researchProfiles, researchSymbols } from "@/lib/data/seed";
import { sharedSecLimiterConfigured } from "@/lib/sec/shared-limiter";
import { collectBoundedEvidence } from "./fundamental-batch";
import { STUDIO_REFRESH_MS, studioRefreshSlot, rotatingEvidenceOrder, reusableFinancialEvidence } from "./refresh-policy";
import { getFundamentalEvidence } from "./fundamentals";
import { getUniversePerformance } from "./universe";
import { candidateBenchmarkMatches, discoveryProfile } from "./research-candidates";
import { getDailyResearchPool, getResearchNews, getCandidateHistory, getDiscoveredFinancials, type DiscoveredFinancials } from "./daily-research.server";
import { deriveCompanyResearch, deriveMarketResearch, deriveStudioSnapshot, unavailableFundamentals, unavailablePerformance } from "./snapshot-logic";
import type { FundamentalEvidence, NewsEvidence, StudioSnapshot, PerformanceEvidence } from "./types";

const symbols = [...researchSymbols, "SPY"];
const noNews: NewsEvidence = { status: "unavailable", source: "Alpaca News", retrievedAt: null, reason: "News feed unavailable.", items: [] };
const cachedFundamentals = unstable_cache(async(symbol:string,price:number|null)=>{
  const result=await getFundamentalEvidence(symbol,price);
  if(!reusableFinancialEvidence(result))throw Error("SEC evidence not retrieved; retry on a later refresh.");
  return result;
}, ["studio-fundamentals-v7"], { revalidate: 3600 });
async function buildSnapshot(): Promise<StudioSnapshot> {
  // The discovery scan is shared with the existing daily discovery page/cron.
  const slot=studioRefreshSlot();
  const poolPromise=getDailyResearchPool();
  const newsPromise=getResearchNews(poolPromise).catch(()=>noNews);
  const candidateHistoryPromise=poolPromise.then(pool=>getCandidateHistory(pool));
  const history = await getUniversePerformance(symbols).catch(() => ({} as Record<string,PerformanceEvidence>));
  const performance = (symbol: string) => history[symbol] ?? unavailablePerformance(symbol, "Comparable completed-session history is unavailable.");
  // Keep the baseline market regime and breadth comparable across days.
  const market = deriveMarketResearch(performance("SPY"), researchSymbols.map(performance));
  const configured=sharedSecLimiterConfigured();
  const fundamentalsPromise=configured ? collectBoundedEvidence(rotatingEvidenceOrder(researchSymbols,slot),3,45_000,async symbol=>{
    const p=performance(symbol);
    const price=p.status==="ok"&&Number.isFinite(p.latestClose)?p.latestClose:null;
    return (process.env.NODE_ENV==="test"?getFundamentalEvidence:cachedFundamentals)(symbol,price);
  }):Promise.resolve(new Map<string,FundamentalEvidence>());
  const discoveredPromise=Promise.all([poolPromise,candidateHistoryPromise]).then(async ([pool,prices])=>{
    const aligned=candidateBenchmarkMatches(prices.SPY,market.performance)&&pool.asOf===market.performance.asOf;
    const readPrice=(symbol:string)=>aligned&&prices[symbol]?.status==="ok"&&prices[symbol]?.asOf===market.performance.asOf?prices[symbol]:unavailablePerformance(symbol,"Daily discovery history is incomplete or does not match the same SPY session.");
    // Two bounded additional workers, maximum twenty issuers. All SEC calls share the existing global limiter.
    const eligible=pool.candidates.map(c=>c.symbol).filter(symbol=>readPrice(symbol).status==="ok");
    const data=configured&&eligible.length?await collectBoundedEvidence(rotatingEvidenceOrder(eligible,slot),2,35_000,symbol=>getDiscoveredFinancials(pool,symbol,readPrice(symbol).latestClose)):new Map<string,DiscoveredFinancials>();
    return {pool,readPrice,data};
  });
  const [fundamentals,discovered,news]=await Promise.all([fundamentalsPromise,discoveredPromise,newsPromise]);
  const now=new Date();
  const companies=researchProfiles.map(profile=>deriveCompanyResearch(profile,performance(profile.symbol),fundamentals.get(profile.symbol) ?? unavailableFundamentals(profile.symbol,configured ? "Financial evidence did not complete within the bounded refresh; check individual filings or the next refresh." : "Automatic SEC research is not configured; individual filings remain available on company pages."),news,market,now));
  for(const row of discovered.pool.candidates){
    const result=discovered.data.get(row.symbol);
    const profile=result?.profile??discoveryProfile(row,discovered.pool);
    companies.push(deriveCompanyResearch(profile,discovered.readPrice(row.symbol),result?.fundamentals??unavailableFundamentals(row.symbol,"Discovered candidate awaits complete, verified issuer, price and financial evidence."),news,market,now));
  }
  const {sampleDate,asOf,sampled,candidates,reason,issuerScreen}=discovered.pool;
  return {...deriveStudioSnapshot(market,companies,news,now,true),discovery:{sampleDate,asOf,sampled,selected:candidates.length,reason,issuerScreen}};
}
// A new time-bucket key requests fresh work rather than returning a stale
// previous bucket while Next performs asynchronous revalidation.
const cachedSnapshot = unstable_cache(async(slot:number)=>{void slot;return buildSnapshot();}, ["studio-snapshot-v14-financial-evidence"], { revalidate: STUDIO_REFRESH_MS/1000 });
let pending: Promise<StudioSnapshot> | undefined;
function rawSnapshot(): Promise<StudioSnapshot> {
  if (!pending) pending = (process.env.NODE_ENV === "test" ? buildSnapshot() : cachedSnapshot(studioRefreshSlot())).finally(() => { pending = undefined; });
  return pending;
}
/** Rankings are withheld once the snapshot or its news is over 15 minutes old. Cheap: no network. */
function withheld(result: StudioSnapshot, now = new Date()): StudioSnapshot | null {
  if (now.getTime() - Date.parse(result.generatedAt) > 15*60*1000 || (result.news.status === "ok" && (!result.news.retrievedAt || now.getTime() - Date.parse(result.news.retrievedAt) > 15*60*1000))) {
    const staleNews = {...result.news,status:"unavailable" as const,reason:"Cached news is stale; rankings withheld until a fresh check."};
    return {...deriveStudioSnapshot(result.market,result.companies.map(company=>deriveCompanyResearch(company,company.performance,company.fundamentals,staleNews,result.market,now)),staleNews,new Date(result.generatedAt),true),discovery:result.discovery};
  }
  return null;
}
async function finish(result: StudioSnapshot): Promise<StudioSnapshot> {
  return withheld(result) ?? enrichVerifiedPeers(result,(await readLuna()).reports);
}

export async function getStudioSnapshot(): Promise<StudioSnapshot> { return finish(await rawSnapshot()); }
/** Builds and checks the snapshot (about a minute, including the slow peer check) and saves the finished copy. Run by the 15-minute cron. */
let building: Promise<StudioSnapshot> | undefined;
export async function refreshStudioSnapshot(bucket = archiveBucket()): Promise<StudioSnapshot> {
  // Build directly: the Next cache above can hand back an older copy while it revalidates, which would be saved again unchanged.
  if (!building) building = buildSnapshot().finally(() => { building = undefined; });
  const done = await finish(await building);
  if (bucket) await saveLatest(bucket, done).catch(() => null);
  return done;
}
/** Pages: the saved finished copy while it is under 15 minutes old (only the cheap stale check runs); otherwise a live build, which is then saved. */
export async function getSavedStudioSnapshot(bucket = archiveBucket()): Promise<StudioSnapshot> {
  const saved = bucket ? await readLatest(bucket) : null;
  return saved && savedIsFresh(saved, Date.now()) ? withheld(saved) ?? saved : refreshStudioSnapshot(bucket);
}

/** The market-regime page needs only SPY, breadth and sector returns, not the SEC and discovery work in the full snapshot. */
export async function getMarketRegime(){
  const history = await getUniversePerformance(symbols).catch(() => ({} as Record<string,PerformanceEvidence>));
  const performance = (symbol: string) => history[symbol] ?? unavailablePerformance(symbol, "Comparable completed-session history is unavailable.");
  return {market: deriveMarketResearch(performance("SPY"), researchSymbols.map(performance)), companies: researchProfiles.map(({symbol,sector})=>({sector,performance:performance(symbol)}))};
}
