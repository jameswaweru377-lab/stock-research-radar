import type {AlpacaCorporateActionResult} from "./market/alpaca-corporate-actions";
import type {AnnualFilingValue} from "./sec/annual-growth";

export type ValueSplitAdjustment={factor:number;dates:string[];source:string;retrievedAt:string};
const time=(s:string)=>Date.parse(s+"T00:00:00Z");
const day=86_400_000;
const ambiguous=new Set(["stock dividend","spin-off","cash merger","stock merger","stock and cash merger","name change","unit split","reorganization","rights distribution","redemption","worthless removal"]);

/** Return EPS in the share units of the selected completed closing session. */
export function splitAwareAnnualEps(filing:AnnualFilingValue,symbol:string,session:string,actions:AlpacaCorporateActionResult|undefined){
 if(!actions||actions.symbol!==symbol||(actions.status!=="ok"&&actions.status!=="empty")||
  !actions.retrievedAt||!Number.isFinite(Date.parse(actions.retrievedAt))||actions.retrievedAt.slice(0,10)<session||
  !Number.isFinite(time(session))||actions.start>filing.latestEnd||actions.end<session||filing.filed>=session||
  !Number.isFinite(filing.eps)||filing.eps<=0)return null;
 let factor=1;
 const dates=new Map<string,number>();
 for(const event of actions.events){
  const date=event.effectiveDate??event.processDate;
  if(date<=filing.latestEnd||date>session)continue;
  if(ambiguous.has(event.type))return null;
  if(event.type!=="forward split"&&event.type!=="reverse split")continue;
  if(!event.effectiveDate||event.effectiveDateKind!=="ex-date"||event.relatedSymbol||date<=filing.filed||
   event.processDate>session||event.newRate===null||event.oldRate===null||event.oldRate<=0||
   !Number.isFinite(event.newRate)||!Number.isFinite(event.oldRate)||dates.has(date))return null;
  const ratio=event.newRate/event.oldRate;
  if(!Number.isFinite(ratio)||ratio<=0||(event.type==="forward split"?ratio<=1:ratio>=1))return null;
  dates.set(date,ratio);factor*=ratio;
 }
 // A filing fact may use the charter or distribution date rather than first post-split trading.
 for(const hint of filing.splitHints){
  const corroborated=[...dates].filter(([date,ratio])=>Math.abs(time(date)-time(hint.date))<=3*day&&Math.abs(ratio-hint.ratio)<1e-8);
  if(corroborated.length!==1)return null;
 }
 const eps=filing.eps/factor;
 if(!Number.isFinite(eps)||eps<=0)return null;
 const adjustment:ValueSplitAdjustment|null=dates.size?{factor,dates:[...dates.keys()].sort(),source:actions.source,retrievedAt:actions.retrievedAt}:null;
 return {eps,adjustment};
}
