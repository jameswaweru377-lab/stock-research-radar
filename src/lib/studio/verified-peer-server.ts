import { unstable_cache } from "next/cache";
import { getSecResearch } from "../sec/service";
import { sharedSecLimiterConfigured } from "../sec/shared-limiter";
import { getPerformanceBundle } from "./performance";
import { assessFundamentals } from "./fundamentals";
import { collectBoundedEvidence } from "./fundamental-batch";
import { candidateBenchmarkMatches } from "./research-candidates";
import { peerRequests, verifiedPeerContext } from "./verified-peer-evidence";
import { deriveStudioSnapshot } from "./snapshot-logic";
import type { LunaReport } from "./luna";
import type { StudioSnapshot } from "./types";

const load = unstable_cache(async (symbols:string[],session:string) => {
  // The same completed-session prices and SEC provider used by the baseline.
  const [prices,issuers]=await Promise.all([
    getPerformanceBundle(symbols),
    collectBoundedEvidence(symbols.filter(s=>s!=="SPY"),2,18000,getSecResearch),
  ]);
  return {prices,issuers:Object.fromEntries(issuers),session};
},["luna-independent-peers-v1"],{revalidate:3600});

export async function enrichVerifiedPeers(snapshot:StudioSnapshot,reports:LunaReport[]):Promise<StudioSnapshot>{
  if(!sharedSecLimiterConfigured() || snapshot.news.status!=="ok" || !snapshot.market.performance.asOf) return snapshot;
  const requests=peerRequests(snapshot,reports);
  if(!requests.length) return snapshot;
  const contexts:Record<string,ReturnType<typeof verifiedPeerContext>>={};
  // Limit each group to one focal ticker and four nominated peers.
  await Promise.all(requests.map(async ({symbol,peers})=>{
    try {
      const focal=snapshot.companies.find(c=>c.symbol===symbol);
      if(!focal)return;
      const {prices,issuers}=await load([symbol,...peers,"SPY"].sort(),snapshot.market.performance.asOf!);
      if(!candidateBenchmarkMatches(prices.SPY,snapshot.market.performance) || !issuers[symbol])return;
      contexts[symbol]=verifiedPeerContext(focal,issuers[symbol],peers.flatMap(p=>{
        const sec=issuers[p],performance=prices[p];
        if(!sec||!performance||performance.status!=="ok")return [];
        return [{sec,performance,fundamentals:assessFundamentals(p,sec,performance.latestClose)}];
      }));
    }catch{/* Unavailable evidence leaves baseline untouched. */}
  }));
  if(!Object.values(contexts).some(x=>x.length))return snapshot;
  const result=deriveStudioSnapshot(snapshot.market,snapshot.companies,snapshot.news,new Date(snapshot.generatedAt),true,contexts);
  return {...result,discovery:snapshot.discovery,companies:result.companies.map(c=>{
    const before=snapshot.companies.find(x=>x.symbol===c.symbol);
    const peers=contexts[c.symbol];
    if(!peers || peers.length<3 || before?.score==null || c.score==null || c.peerValuation?.basis!=="industry")return c;
    return {...c,verifiedPeerEvidence:{symbols:peers.map(p=>p.symbol),financialAsOf:c.fundamentals.asOf,priceAsOf:c.performance.asOf,beforeScore:before.score,afterScore:c.score,beforeRank:snapshot.companies.filter(x=>x.status==="researched").findIndex(x=>x.symbol===c.symbol)+1,afterRank:result.companies.filter(x=>x.status==="researched").findIndex(x=>x.symbol===c.symbol)+1}};
  })};
}
