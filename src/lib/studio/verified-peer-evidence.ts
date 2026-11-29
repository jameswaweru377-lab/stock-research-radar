import { deriveSectorContext } from "./sector";
import type { CompanyResearch, FundamentalEvidence, PerformanceEvidence, StudioSnapshot, PeerVerificationRow, PeerVerificationRun } from "./types";
import type { SecResearchResult } from "../sec/service";
import type { LunaReport } from "./luna";

const specialized = (c:CompanyResearch) => /biotech|biopharma|bank|insurance|financial/i.test(c.industry+" "+c.sector);
export function planPeerRequests(snapshot: StudioSnapshot, reports: LunaReport[], now = new Date()) {
  const eligible = new Set(snapshot.companies.filter(c => c.status === "researched" && c.peerValuation?.basis === "neutral" && c.fundamentals.pe !== null && !specialized(c)).slice(0,15).map(c => c.symbol));
  const tracked = new Set(snapshot.companies.map(c => c.symbol));
  const requests: {symbol:string; peers:string[]}[] = [];
  const diagnostics: PeerVerificationRun["companies"] = [];
  const seen = new Set<string>();
  let remaining = 12;
  for (const report of [...reports].sort((a,b)=>Date.parse(b.generatedAt)-Date.parse(a.generatedAt))) {
    const age = now.valueOf()-Date.parse(report.generatedAt);
    if(report.kind !== "verification" || !Number.isFinite(age) || age < 0 || age > 7*86400000 || !Array.isArray(report.peerSuggestions)) continue;
    for(const row of report.peerSuggestions) {
      if(!row || !report.symbols.includes(row.symbol) || seen.has(row.symbol) || !Array.isArray(row.peers)) continue;
      seen.add(row.symbol);
      const peers = [...new Set(row.peers.filter(p=>typeof p==="string" && /^[A-Z][A-Z0-9.-]{0,9}$/.test(p)))].slice(0,4);
      const focal=snapshot.companies.find(c=>c.symbol===row.symbol);
      const why = !focal ? "Focal company is outside current research pool" : specialized(focal) ? "Specialized industry; generic P/E comparison withheld" : focal.status!=="researched" ? "Focal company is unranked ("+focal.status+"); "+(focal.fundamentals.status==="unavailable"?"financial evidence unavailable":focal.performance.status!=="ok"?"market history unavailable":"ranking evidence gate not met") : focal.peerValuation?.basis!=="neutral" ? "Focal valuation already has comparable evidence" : focal.fundamentals.pe===null ? "Focal P/E unavailable" : !eligible.has(row.symbol) ? "Outside current top 15 verification scope" : remaining<3 ? "Deferred by bounded peer retrieval budget" : null;
      const selected=why?[]:peers.filter(p=>!tracked.has(p)).slice(0,Math.min(4,remaining));
      if(selected.length){remaining-=selected.length;requests.push({symbol:row.symbol,peers:selected});}
      diagnostics.push({symbol:row.symbol,reason:why??(selected.length?"Peer retrieval requested":"No external peer suggestions available"),peers:peers.map(symbol=>({symbol,reason:why??(tracked.has(symbol)?"Already in tracked universe; not fetched as external peer":selected.includes(symbol)?"Awaiting retrieval":"Deferred by bounded peer retrieval budget"),status:selected.includes(symbol)?"pending":"skipped"}))});
    }
  }
  return {requests,diagnostics};
}
export function peerRequests(snapshot:StudioSnapshot,reports:LunaReport[],now=new Date()){return planPeerRequests(snapshot,reports,now).requests;}

type Evidence = {sec:SecResearchResult; performance:PerformanceEvidence; fundamentals:FundamentalEvidence};
export function inspectVerifiedPeerContext(focal:CompanyResearch, issuer:SecResearchResult|undefined, candidates:{symbol:string;sec?:SecResearchResult;performance?:PerformanceEvidence;fundamentals?:FundamentalEvidence}[]):{verified:CompanyResearch[];rows:PeerVerificationRow[]} {
  const rejectFocal = !issuer ? "Focal SEC retrieval did not complete" : issuer.status!=="ok" ? "Focal SEC record unavailable ("+issuer.status+")" : issuer.symbol!==focal.symbol || (focal.discovery && issuer.cik!==focal.discovery.cik) ? "Focal SEC issuer mismatch" : issuer.identity?.entityType!=="operating" || !issuer.identity.listings.some(l=>l.symbol===focal.symbol) ? "Focal SEC operating issuer/listing not verified" : specialized(focal) ? "Specialized industry; generic P/E comparison withheld" : null;
  const seen=new Set(issuer?.status==="ok"?[issuer.cik]:[]);
  const verified:CompanyResearch[]=[];
  const rows:PeerVerificationRow[]=[];
  for(const {symbol,sec,performance,fundamentals} of candidates) {
    const details={symbol,issuerSic:issuer?.status==="ok"?issuer.identity?.sic:undefined,peerSic:sec?.status==="ok"?sec.identity?.sic:undefined,focalFiscal:focal.fundamentals.asOf,peerFiscal:fundamentals?.asOf??null,priceAsOf:performance?.asOf??null,peerPe:fundamentals?.pe??null};
    let reason=rejectFocal;
    if(!reason){
      if(!sec)reason="SEC retrieval did not complete within time budget";
      else if(sec.status!=="ok")reason="SEC record unavailable ("+sec.status+")";
      else if(sec.symbol!==symbol||seen.has(sec.cik))reason="SEC ticker or distinct issuer check failed";
      else if(sec.identity?.entityType!=="operating")reason="SEC operating issuer identity not verified";
      else if(issuer?.status!=="ok"||sec.identity.sic!==issuer.identity?.sic)reason="SEC industry code does not match focal issuer";
      else if(!sec.identity.listings.some(l=>l.symbol===sec.symbol && /^(NYSE|NASDAQ|NYSE AMERICAN|NYSE MKT|AMEX)$/i.test(l.exchange)))reason="Eligible US exchange listing not verified";
      else if(!performance||performance.status!=="ok")reason="Comparable market price unavailable ("+(performance?.status??"missing")+")";
      else if(!fundamentals||fundamentals.symbol!==sec.symbol||performance.symbol!==sec.symbol)reason="Financial or price issuer mismatch";
      else if(performance.asOf!==focal.performance.asOf||performance.source!==focal.performance.source)reason="Market source or completed price session mismatch";
      else if(fundamentals.asOf!==focal.fundamentals.asOf)reason="Fiscal year-end differs from focal issuer";
      else if(fundamentals.source!==focal.fundamentals.source)reason="Financial evidence source mismatch";
      else if(fundamentals.pe===null||!Number.isFinite(fundamentals.pe)||fundamentals.pe<=0)reason="Positive annual P/E unavailable";
      else {
        const peer:CompanyResearch={symbol:sec.symbol,name:sec.company,sector:focal.sector,industry:focal.industry,performance,fundamentals,status:"insufficient",score:null,reasons:[],cautions:[]};
        if(deriveSectorContext(focal,[peer]).valuationComparison.sampleCount!==1)reason="Fiscal or market evidence provenance/valuation eligibility incomplete";
        else {seen.add(sec.cik);verified.push(peer);}
      }
    }
    rows.push({...details,status:reason?"rejected":"verified",reason:reason??"Comparable SEC and completed-session market evidence verified"});
  }
  return {verified,rows};
}
export function verifiedPeerContext(focal:CompanyResearch,issuer:SecResearchResult,candidates:Evidence[]):CompanyResearch[]{
  return inspectVerifiedPeerContext(focal,issuer,candidates.map(c=>({...c,symbol:c.performance.symbol}))).verified;
}
