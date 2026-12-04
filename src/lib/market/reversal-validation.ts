/** Offline reference labels. Never use future SIP bars as live signal inputs. */
const MINUTE=60_000;
const SWING_MIN=0.005;
// Permit only floating-point roundoff at the stated inclusive threshold.
const meetsSwing=(value:number)=>value>=SWING_MIN-1e-12;
const LEAD=MINUTE;
const LAG=3*MINUTE;
const CONTEXT=3;
export type ReversalAlert={at:string;action:"CAUTION"|"SELL"|"STRONG SELL"|"RECOVERY WATCH"|"BUY"|"STRONG BUY"};
export type ReversalReferenceInput={from:string;to:string;referenceBars:{timestamp:string;close:number}[];alerts:ReversalAlert[]};
type Direction="bearish"|"bullish";
type Match={pivotAt:string;alertAt:string;action:ReversalAlert["action"];leadSeconds:number};
export type ReversalScore={referenceEvents:number;detectedEvents:number;missedEvents:number;falseAlerts:number;duplicateAlerts:number;unscoredAlerts:number;precisionPct:number|null;recallPct:number|null;missedPivotAt:string[];matches:Match[]};
export type ReversalValidation={possiblePivots:number;measuredPivots:number;bearish:ReversalScore;bullish:ReversalScore};
const iso=(n:number)=>new Date(n).toISOString();
const pct=(n:number,d:number)=>d?100*n/d:null;
const direction=(a:ReversalAlert["action"]):Direction=>["CAUTION","SELL","STRONG SELL"].includes(a)?"bearish":"bullish";
export function validateReversals(input:ReversalReferenceInput):ReversalValidation{
  const from=Date.parse(input.from),to=Date.parse(input.to);
  if(!Number.isFinite(from)||!Number.isFinite(to)||from>=to||from%MINUTE||to%MINUTE||
    to-from>7*3600_000||input.referenceBars.length>1000||input.alerts.length>30_000)throw Error("Invalid reference window");
  const closes=new Map<number,number>();
  for(const b of input.referenceBars){
    const t=Date.parse(b.timestamp)+MINUTE;
    if(!Number.isFinite(t)||t%MINUTE||!Number.isFinite(b.close)||b.close<=0||closes.has(t))throw Error("Invalid or duplicate reference bar");
    closes.set(t,b.close);
  }
  // Minute timestamps denote the OPEN of a bar; a pivot is timestamped at its close.
  // Three preceding and three subsequent consecutive minute closes must exist in the replay window.
  // Strict extrema prevent flat plateaus from creating duplicate reference labels.
  const possible:number[]=[],measured=new Set<number>(),events:Record<Direction,number[]>={bearish:[],bullish:[]};
  for(let t=from+(CONTEXT+1)*MINUTE;t<=to-CONTEXT*MINUTE;t+=MINUTE){
    possible.push(t);
    const values=Array.from({length:7},(_,i)=>closes.get(t+(i-CONTEXT)*MINUTE));
    if(values.some(v=>v===undefined))continue;
    measured.add(t);
    const [before,,,pivot,,,after]=values as number[];
    const others=values.filter((_,i)=>i!==CONTEXT) as number[];
    if(others.every(x=>x<pivot)&&meetsSwing(pivot/before-1)&&meetsSwing(1-after/pivot))events.bearish.push(t);
    if(others.every(x=>x>pivot)&&meetsSwing(1-pivot/before)&&meetsSwing(after/pivot-1))events.bullish.push(t);
  }
  const alerts=input.alerts.map(a=>({...a,time:Date.parse(a.at)})).sort((a,b)=>a.time-b.time);
  if(alerts.some(a=>!Number.isFinite(a.time)||a.time<from||a.time>to))throw Error("Alert outside reference window");
  const score=(side:Direction):ReversalScore=>{
    const pivots=events[side],matched=new Set<number>(),matches:Match[]=[];
    let duplicateAlerts=0,falseAlerts=0,unscoredAlerts=0;
    for(const alert of alerts.filter(a=>direction(a.action)===side)){
      const candidates=pivots.filter(t=>alert.time>=t-LEAD&&alert.time<=t+LAG);
      const next=candidates.find(t=>!matched.has(t));
      if(next!==undefined){matched.add(next);matches.push({pivotAt:iso(next),alertAt:alert.at,action:alert.action,leadSeconds:(next-alert.time)/1000});continue;}
      if(candidates.length){duplicateAlerts++;continue;}
      // For a negative decision, require EVERY possible matching minute to be observable.
      // Gaps and edge truncation are unknown, not false positives.
      const first=Math.ceil((alert.time-LAG)/MINUTE)*MINUTE,last=Math.floor((alert.time+LEAD)/MINUTE)*MINUTE;
      let complete=true;
      for(let t=first;t<=last;t+=MINUTE)if(!measured.has(t)){complete=false;break;}
      if(complete)falseAlerts++;else unscoredAlerts++;
    }
    return {referenceEvents:pivots.length,detectedEvents:matched.size,missedEvents:pivots.length-matched.size,falseAlerts,duplicateAlerts,unscoredAlerts,
      precisionPct:pct(matched.size,matched.size+falseAlerts),recallPct:pct(matched.size,pivots.length),missedPivotAt:pivots.filter(t=>!matched.has(t)).map(iso),matches};
  };
  return {possiblePivots:possible.length,measuredPivots:measured.size,bearish:score("bearish"),bullish:score("bullish")};
}
