import {relativePeScore,type SnowflakeEvidence,type SnowflakeReason} from "./portfolio-snowflake";
import {getSecAnnualValueEvidence} from "./sec/service";
import {collectBoundedEvidence} from "./studio/fundamental-batch";
import {getValueCorporateActions,type AlpacaCorporateActionResult} from "./market/alpaca-corporate-actions";
import {splitAwareAnnualEps} from "./portfolio-value-basis";

const day=86_400_000;
const maxPeriodGap=90*day;

/** Same-session closes and full-year filing EPS for the entire comparison, never a mixed basis. */
type LoadActions=(symbols:readonly string[])=>Promise<Record<string,AlpacaCorporateActionResult>>;
export async function enrichSnowflakeValue(evidence:SnowflakeEvidence,load=getSecAnnualValueEvidence,loadActions:LoadActions=getValueCorporateActions):Promise<SnowflakeEvidence>{
 const cutoff=Date.parse(evidence.session+"T00:00:00Z");
 const batches=Object.entries(evidence.valueCandidates??{}).slice(0,2);
 if(!Number.isFinite(cutoff)||!batches.length)return evidence;
 const candidates=new Map(batches.flatMap(([,group])=>[group.focal,...group.peers.slice(0,5)]).map(row=>[row.issuer,row]));
 const [facts,actions]=await Promise.all([
  collectBoundedEvidence([...candidates.keys()],2,5_000,issuer=>load(issuer,candidates.get(issuer)!.symbol,cutoff)),
  loadActions([...candidates.values()].map(row=>row.symbol)).catch(()=>({} as Record<string,AlpacaCorporateActionResult>)),
 ]);
 const basis=(issuer:string,symbol:string)=>{
  const fact=facts.get(issuer);
  if(!fact)return null;
  const verified=splitAwareAnnualEps(fact,symbol,evidence.session,Object.hasOwn(actions,symbol)?actions[symbol]:undefined);
  return verified?{...fact,...verified}:null;
 };
 const issuers={...evidence.issuers},valueFilings={...evidence.valueFilings},reasons={...evidence.reasons};
 const note=(symbol:string,value:SnowflakeReason)=>{reasons[symbol]={...reasons[symbol],value};};
 for(const [symbol,{focal,peers}] of batches){
  if(!Object.hasOwn(issuers,symbol)||issuers[symbol].value!==null||issuers[symbol].issuer!==focal.issuer)continue;
  const fact=basis(focal.issuer,focal.symbol);
  if(!fact){
   const filing=facts.get(focal.issuer);
   const action=Object.hasOwn(actions,symbol)?actions[symbol]:undefined;
   const diagnostic=action?.diagnostic;
   note(symbol,!filing?"value-filing-unverified":
    diagnostic==="disabled"?"value-actions-disabled":diagnostic==="denied"?"value-actions-denied":
    diagnostic==="limited"?"value-actions-limited":diagnostic==="incomplete"||action?.status==="partial"?"value-actions-incomplete":
    diagnostic==="busy"?"value-actions-busy":diagnostic==="unavailable"?"value-actions-unavailable":
    action?.status==="empty"&&filing.splitHints.length?"value-actions-unconfirmed":"value-share-basis-unverified");
   continue;
  }
  const end=Date.parse(fact.latestEnd);
  const matched=new Set([focal.issuer]);
  const accepted=peers.slice(0,5).flatMap(row=>{
   const f=basis(row.issuer,row.symbol);
   const gap=Math.abs(Date.parse(f?.latestEnd??"")-end);
   if(!f||matched.has(row.issuer)||!Number.isFinite(gap)||gap>maxPeriodGap)return [];
   const pe=row.close/f.eps;
   if(!Number.isFinite(pe)||pe<1)return [];
   matched.add(row.issuer);
   return [{pe,symbol:row.symbol,latestEnd:f.latestEnd,sourceUrl:f.sourceUrl,adjustment:f.adjustment}];
  });
  const score=relativePeScore(focal.close/fact.eps,accepted.map(p=>p.pe));
  if(score===null){
   note(symbol,accepted.length<3?"value-filing-peers-insufficient":"pe-incompatible");continue;
  }
  if(Object.hasOwn(reasons,symbol)){
   const rest={...reasons[symbol]};delete rest.value;
   if(Object.keys(rest).length)reasons[symbol]=rest;else delete reasons[symbol];
  }
  issuers[symbol]={...issuers[symbol],value:score};
  valueFilings[symbol]={latestEnd:fact.latestEnd,sourceUrl:fact.sourceUrl,adjustment:fact.adjustment,peers:accepted.map(({pe:_,...p})=>{void _;return p;})};
 }
 return {...evidence,issuers,valueFilings,reasons};
}
