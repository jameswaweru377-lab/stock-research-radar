import {cheaperPeers,maxValueFilingPeers,minFilingValuePeers,relativePeScore,type SnowflakeEvidence,type SnowflakeReason,type ValuePeerChecks} from "./portfolio-snowflake";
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
 const candidates=new Map(batches.flatMap(([,group])=>[group.focal,...group.peers.slice(0,maxValueFilingPeers)]).map(row=>[row.issuer,row]));
 const [facts,actions]=await Promise.all([
  collectBoundedEvidence([...candidates.keys()],2,5_000,async issuer=>{
   try{return {status:"completed" as const,filing:await load(issuer,candidates.get(issuer)!.symbol,cutoff)};}
   catch{return {status:"failed" as const};}
  }),
  loadActions([...candidates.values()].map(row=>row.symbol)).catch(()=>({} as Record<string,AlpacaCorporateActionResult>)),
 ]);
 const basis=(issuer:string,symbol:string)=>{
  const entry=facts.get(issuer);
  const fact=entry?.status==="completed"?entry.filing:null;
  if(!fact)return null;
  const verified=splitAwareAnnualEps(fact,symbol,evidence.session,Object.hasOwn(actions,symbol)?actions[symbol]:undefined);
  return verified?{...fact,...verified}:null;
 };
 const issuers={...evidence.issuers},valueFilings={...evidence.valueFilings},reasons={...evidence.reasons};
 const valuePeerChecks:NonNullable<SnowflakeEvidence["valuePeerChecks"]>={};
 const note=(symbol:string,value:SnowflakeReason)=>{reasons[symbol]={...reasons[symbol],value};};
 for(const [symbol,{focal,peers}] of batches){
  if(!Object.hasOwn(issuers,symbol)||issuers[symbol].value!==null||issuers[symbol].issuer!==focal.issuer)continue;
  const fact=basis(focal.issuer,focal.symbol);
  if(!fact){
   const entry=facts.get(focal.issuer);
   const filing=entry?.status==="completed"?entry.filing:null;
   const action=Object.hasOwn(actions,symbol)?actions[symbol]:undefined;
   const diagnostic=action?.diagnostic;
   // A completed SEC read with no usable filing EPS, where the saved annual earnings were already not positive,
   // most often means a reported loss. Keep that plainer reason instead of suggesting a verification failure.
   const loss=entry?.status==="completed"&&reasons[symbol]?.value==="positive-earnings-missing";
   note(symbol,!filing?(loss?"positive-earnings-missing":"value-filing-unverified"):
    diagnostic==="disabled"?"value-actions-disabled":diagnostic==="denied"?"value-actions-denied":
    diagnostic==="limited"?"value-actions-limited":diagnostic==="incomplete"||action?.status==="partial"?"value-actions-incomplete":
    diagnostic==="busy"?"value-actions-busy":diagnostic==="unavailable"?"value-actions-unavailable":
    action?.status==="empty"&&filing.splitHints.length?"value-actions-unconfirmed":"value-share-basis-unverified");
   continue;
  }
  const end=Date.parse(fact.latestEnd);
  const matched=new Set([focal.issuer]);
  const checks:ValuePeerChecks={accepted:0,deadline:0,fetchFailed:0,filing:0,basis:0,period:0,price:0,duplicate:0};
  const accepted=peers.slice(0,maxValueFilingPeers).flatMap(row=>{
   const entry=facts.get(row.issuer);
   if(!entry){checks.deadline++;return [];}
   if(entry.status==="failed"){checks.fetchFailed++;return [];}
   if(!entry.filing){checks.filing++;return [];}
   const f=basis(row.issuer,row.symbol);
   if(!f){checks.basis++;return [];}
   if(matched.has(row.issuer)){checks.duplicate++;return [];}
   const gap=Math.abs(Date.parse(f.latestEnd)-end);
   if(!Number.isFinite(gap)||gap>maxPeriodGap){checks.period++;return [];}
   const pe=row.close/f.eps;
   if(!Number.isFinite(pe)||pe<1){checks.price++;return [];}
   checks.accepted++;
   matched.add(row.issuer);
   return [{pe,symbol:row.symbol,latestEnd:f.latestEnd,sourceUrl:f.sourceUrl,adjustment:f.adjustment}];
  });
  const score=relativePeScore(focal.close/fact.eps,accepted.map(p=>p.pe),minFilingValuePeers);
  if(score===null){
   if(accepted.length<minFilingValuePeers)valuePeerChecks[symbol]=checks;
   note(symbol,accepted.length<minFilingValuePeers?"value-filing-peers-insufficient":"pe-incompatible");continue;
  }
  if(Object.hasOwn(reasons,symbol)){
   const rest={...reasons[symbol]};delete rest.value;
   if(Object.keys(rest).length)reasons[symbol]=rest;else delete reasons[symbol];
  }
  issuers[symbol]={...issuers[symbol],value:score};
  valueFilings[symbol]={latestEnd:fact.latestEnd,sourceUrl:fact.sourceUrl,adjustment:fact.adjustment,moreExpensiveThan:cheaperPeers(focal.close/fact.eps,accepted.map(p=>p.pe)),peers:accepted.map(({pe:_,...p})=>{void _;return p;})};
 }
 return {...evidence,issuers,valueFilings,reasons,...(Object.keys(valuePeerChecks).length?{valuePeerChecks}:{})};
}
