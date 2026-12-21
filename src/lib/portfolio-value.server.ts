import {relativePeScore,type SnowflakeEvidence} from "./portfolio-snowflake";
import {getSecAnnualValueEvidence} from "./sec/service";
import {collectBoundedEvidence} from "./studio/fundamental-batch";

const day=86_400_000;
const maxPeriodGap=90*day;

/** Same-session closes and full-year filing EPS for the entire comparison, never a mixed basis. */
export async function enrichSnowflakeValue(evidence:SnowflakeEvidence,load=getSecAnnualValueEvidence):Promise<SnowflakeEvidence>{
 const cutoff=Date.parse(evidence.session+"T00:00:00Z");
 const batches=Object.entries(evidence.valueCandidates??{}).slice(0,2);
 if(!Number.isFinite(cutoff)||!batches.length)return evidence;
 const candidates=new Map(batches.flatMap(([,group])=>[group.focal,...group.peers.slice(0,5)]).map(row=>[row.issuer,row]));
 const facts=await collectBoundedEvidence([...candidates.keys()],2,5_000,issuer=>{
  const row=candidates.get(issuer)!;
  return load(issuer,row.symbol,cutoff);
 });
 const issuers={...evidence.issuers},valueFilings={...evidence.valueFilings};
 for(const [symbol,{focal,peers}] of batches){
  if(!Object.hasOwn(issuers,symbol)||issuers[symbol].value!==null||issuers[symbol].issuer!==focal.issuer)continue;
  const fact=facts.get(focal.issuer);
  if(!fact)continue;
  const end=Date.parse(fact.latestEnd);
  const matched=new Set([focal.issuer]);
  const accepted=peers.slice(0,5).flatMap(row=>{
   const f=facts.get(row.issuer);
   const gap=Math.abs(Date.parse(f?.latestEnd??"")-end);
   if(!f||matched.has(row.issuer)||!Number.isFinite(gap)||gap>maxPeriodGap)return [];
   const pe=row.close/f.eps;
   if(!Number.isFinite(pe)||pe<1)return [];
   matched.add(row.issuer);
   return [{pe,symbol:row.symbol,latestEnd:f.latestEnd,sourceUrl:f.sourceUrl}];
  });
  const score=relativePeScore(focal.close/fact.eps,accepted.map(p=>p.pe));
  if(score===null)continue;
  issuers[symbol]={...issuers[symbol],value:score};
  valueFilings[symbol]={latestEnd:fact.latestEnd,sourceUrl:fact.sourceUrl,peers:accepted.map(({pe:_,...p})=>{void _;return p;})};
 }
 return {...evidence,issuers,valueFilings};
}
