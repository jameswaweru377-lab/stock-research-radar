import { unstable_cache } from "next/cache";
import { getSecDiscoveryCatalog } from "../sec/discovery-catalog";
import { getSecResearch } from "../sec/service";
import { sharedSecLimiterConfigured } from "../sec/shared-limiter";
import { getPerformanceBundle } from "./performance";
import { assessFundamentals } from "./fundamentals";
import { collectBoundedEvidence } from "./fundamental-batch";
import { candidateBenchmarkMatches } from "./research-candidates";
import { planPeerRequests, inspectVerifiedPeerContext } from "./verified-peer-evidence";
import { deriveStudioSnapshot } from "./snapshot-logic";
import type { LunaReport } from "./luna";
import type { StudioSnapshot, CompanyResearch } from "./types";

const load = unstable_cache(async (symbols:string[],session:string) => {
  // The same completed-session prices and SEC provider used by the baseline.
  const [prices,issuers]=await Promise.all([
    getPerformanceBundle(symbols),
    collectBoundedEvidence(symbols.filter(s=>s!=="SPY"),2,18000,getSecResearch),
  ]);
  return {prices,issuers:Object.fromEntries(issuers),session};
},["luna-independent-peers-v2"],{revalidate:600});

export async function enrichVerifiedPeers(snapshot:StudioSnapshot,reports:LunaReport[]):Promise<StudioSnapshot>{
  const catalog=sharedSecLimiterConfigured()?await getSecDiscoveryCatalog().catch(()=>null):null;
  const {requests,diagnostics}=planPeerRequests(snapshot,reports,new Date(),catalog?.status==="ok"?catalog.catalog.records:[]);
  const audit={checkedAt:new Date().toISOString(),status:"complete",companies:diagnostics};
  const attach=(value:StudioSnapshot)=>({...value,peerVerification:audit});
  if(!sharedSecLimiterConfigured() || snapshot.news.status!=="ok" || !snapshot.market.performance.asOf){
    audit.status="blocked: SEC configuration, fresh news or market benchmark unavailable";
    for(const row of diagnostics)row.peers=row.peers.map(p=>p.status==="pending"?{...p,status:"skipped",reason:audit.status}:p);
    return attach(snapshot);
  }
  if(!requests.length) return attach(snapshot);
  const contexts:Record<string,CompanyResearch[]>={};
  const clock=Date.now();
  const run=async ({symbol,peers}:{symbol:string;peers:string[]})=>{
    const row=diagnostics.find(d=>d.symbol===symbol)!;
    const fail=(reason:string)=>{row.reason=reason;row.peers=row.peers.map(p=>p.status==="pending"?{...p,status:"rejected",reason}:p);};
    try {
      const focal=snapshot.companies.find(c=>c.symbol===symbol);
      if(!focal){fail("Focal company unavailable");return;}
      const {prices,issuers}=await load([symbol,...peers,"SPY"].sort(),snapshot.market.performance.asOf!);
      if(!candidateBenchmarkMatches(prices.SPY,snapshot.market.performance)){fail("Peer group SPY benchmark does not match snapshot");return;}
      const checked=inspectVerifiedPeerContext(focal,issuers[symbol],peers.map(p=>{
        const sec=issuers[p],performance=prices[p];
        return {symbol:p,sec,performance,fundamentals:sec&&performance?.status==="ok"?assessFundamentals(p,sec,performance.latestClose):undefined};
      }));
      contexts[symbol]=checked.verified;
      row.peers=row.peers.map(p=>checked.rows.find(c=>c.symbol===p.symbol)??p);
      row.reason=checked.verified.length+" of 3 required comparable peers verified";
    }catch{fail("Peer evidence request or cache failed");}
  };
  // Two issuer groups at a time, with existing shared SEC limiter. Cache each
  // group separately so later refreshes can progress beyond earlier batches.
  for(let i=0;i<requests.length;i+=2){
    if(Date.now()-clock>110000){
      audit.status="partial: remaining groups deferred to next refresh";
      for(const {symbol} of requests.slice(i)){const row=diagnostics.find(d=>d.symbol===symbol)!;row.reason="Deferred by bounded batch deadline";row.peers=row.peers.map(p=>p.status==="pending"?{...p,status:"skipped",reason:row.reason}:p);}
      break;
    }
    await Promise.all(requests.slice(i,i+2).map(run));
  }
  if(!Object.values(contexts).some(x=>x.length))return attach(snapshot);
  const result=deriveStudioSnapshot(snapshot.market,snapshot.companies,snapshot.news,new Date(snapshot.generatedAt),true,contexts);
  return {...result,peerVerification:audit,discovery:snapshot.discovery,companies:result.companies.map(c=>{
    const before=snapshot.companies.find(x=>x.symbol===c.symbol);
    const peers=contexts[c.symbol];
    if(!peers || peers.length<3 || before?.score==null || c.score==null || c.peerValuation?.basis!=="industry")return c;
    return {...c,verifiedPeerEvidence:{symbols:peers.map(p=>p.symbol),financialAsOf:c.fundamentals.asOf,priceAsOf:c.performance.asOf,beforeScore:before.score,afterScore:c.score,beforeRank:snapshot.companies.filter(x=>x.status==="researched").findIndex(x=>x.symbol===c.symbol)+1,afterRank:result.companies.filter(x=>x.status==="researched").findIndex(x=>x.symbol===c.symbol)+1}};
  })};
}
