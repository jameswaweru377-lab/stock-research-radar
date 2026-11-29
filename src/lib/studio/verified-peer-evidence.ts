import { deriveSectorContext } from "./sector";
import type { CompanyResearch, FundamentalEvidence, PerformanceEvidence, StudioSnapshot } from "./types";
import type { SecResearchResult } from "../sec/service";
import type { LunaReport } from "./luna";

export function peerRequests(snapshot: StudioSnapshot, reports: LunaReport[], now = new Date()) {
  const eligible = new Set(snapshot.companies.filter(c => c.status === "researched" && c.peerValuation?.basis === "neutral" && c.fundamentals.pe !== null && !/biotech|biopharma|bank|insurance|financial/i.test(c.industry+" "+c.sector)).slice(0,15).map(c => c.symbol));
  const tracked = new Set(snapshot.companies.map(c => c.symbol));
  const requests: {symbol:string; peers:string[]}[] = [];
  const seen = new Set<string>();
  let remaining = 12;
  for (const report of [...reports].sort((a,b)=>Date.parse(b.generatedAt)-Date.parse(a.generatedAt))) {
    const age = now.valueOf()-Date.parse(report.generatedAt);
    if(report.kind !== "verification" || !Number.isFinite(age) || age < 0 || age > 7*86400000 || !Array.isArray(report.peerSuggestions)) continue;
    for(const row of report.peerSuggestions) {
      if(!row || !eligible.has(row.symbol) || !report.symbols.includes(row.symbol) || seen.has(row.symbol) || !Array.isArray(row.peers) || remaining < 3) continue;
      const peers = [...new Set(row.peers.filter(p=>typeof p==="string" && /^[A-Z][A-Z0-9.-]{0,9}$/.test(p) && !tracked.has(p)))].slice(0,Math.min(4,remaining));
      if(!peers.length) continue;
      seen.add(row.symbol); remaining-=peers.length; requests.push({symbol:row.symbol,peers});
    }
  }
  return requests;
}

type Evidence = {sec:SecResearchResult; performance:PerformanceEvidence; fundamentals:FundamentalEvidence};
export function verifiedPeerContext(focal:CompanyResearch, issuer:SecResearchResult, candidates:Evidence[]):CompanyResearch[] {
  if(issuer.status!=="ok" || issuer.symbol!==focal.symbol || (focal.discovery && issuer.cik!==focal.discovery.cik) || issuer.identity?.entityType!=="operating" || !issuer.identity.listings.some(l=>l.symbol===focal.symbol) || /biotech|biopharma|bank|insurance|financial/i.test(focal.industry+" "+focal.sector)) return [];
  const seen=new Set([issuer.cik]);
  const output:CompanyResearch[]=[];
  for(const {sec,performance,fundamentals} of candidates) {
    if(sec.status!=="ok" || seen.has(sec.cik) || sec.identity?.entityType!=="operating" || sec.identity.sic!==issuer.identity.sic || !sec.identity.listings.some(l=>l.symbol===sec.symbol && /^(NYSE|NASDAQ|NYSE AMERICAN|NYSE MKT|AMEX)$/i.test(l.exchange)) || performance.symbol!==sec.symbol || fundamentals.symbol!==sec.symbol || performance.asOf!==focal.performance.asOf || fundamentals.asOf!==focal.fundamentals.asOf || performance.source!==focal.performance.source || fundamentals.source!==focal.fundamentals.source) continue;
    // External companies contribute comparison evidence only, never shortlist membership.
    const peer:CompanyResearch={symbol:sec.symbol,name:sec.company,sector:focal.sector,industry:focal.industry,performance,fundamentals,status:"insufficient",score:null,reasons:[],cautions:[]};
    if(deriveSectorContext(focal,[peer]).valuationComparison.sampleCount!==1) continue;
    seen.add(sec.cik); output.push(peer);
  }
  return output;
}
