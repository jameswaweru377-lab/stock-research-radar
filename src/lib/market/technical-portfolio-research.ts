import {FIVE_MINUTE_MS} from "./technical-five-minute";
import {observeMoverOutcome,type MoverSignal,type SessionSeries} from "./technical-mover-research";
type Position={symbol:string;allocated:number;exitAt:number|null;returnPct:number|null};
/** Long-only cash account model. No leverage, no observed borrow. Missing filled exits invalidate results. */
export function replayResearchPortfolio(signals:MoverSignal[],series:SessionSeries[],horizon:number,costBps:number,startingCash=10000){
 let cash=startingCash,peak=startingCash,maxRealizedDrawdownPct=0,filled=0,closed=0,unresolved=0,rejected=0;
 const history:{symbol:string;at:number;allocated:number;exitAt:number;returnPct:number}[]=[];
 const positions:Position[]=[],timeline:{at:number;equity:number}[]=[];
 const bars=new Map(series.map(s=>[s.symbol,s.bars]));
 const realize=(until:number)=>{
  for(const p of [...positions].sort((a,b)=>(a.exitAt??Infinity)-(b.exitAt??Infinity))){
   if(p.exitAt===null||p.exitAt>until)continue;
   cash+=p.allocated*(1+p.returnPct!/100);positions.splice(positions.indexOf(p),1);closed++;
   // Cost basis for still-open holdings: explicitly realized-equity, not mark-to-market.
   const equity=cash+positions.reduce((n,x)=>n+x.allocated,0);peak=Math.max(peak,equity);maxRealizedDrawdownPct=Math.max(maxRealizedDrawdownPct,(peak-equity)/peak*100);
   timeline.push({at:p.exitAt,equity});
  }
 };
 for(const s of [...signals].sort((a,b)=>a.at-b.at||b.rankScore-a.rankScore||a.symbol.localeCompare(b.symbol))){
  realize(s.at);
  if(s.setup.direction!=="bullish"||positions.length>=5||positions.some(p=>p.symbol===s.symbol)||cash<startingCash*.1){rejected++;continue;}
  const result=observeMoverOutcome(s,bars.get(s.symbol)??[],horizon,costBps);
  if(result.status==="not-filled"){rejected++;continue;}
  const allocated=startingCash*.1;cash-=allocated;filled++;
  if(result.status==="unresolved"){unresolved++;positions.push({symbol:s.symbol,allocated,exitAt:null,returnPct:null});continue;}
  if(result.status==="closed"){positions.push({symbol:s.symbol,allocated,exitAt:result.exitAt,returnPct:result.returnPct});history.push({symbol:s.symbol,at:s.at,allocated,exitAt:result.exitAt,returnPct:result.returnPct});}
 }
 realize(Infinity);
 let markedPeak=startingCash,markedDrawdown=0;
 const markTimes=[...new Set(history.flatMap(p=>Array.from({length:(p.exitAt-p.at)/FIVE_MINUTE_MS},(_,i)=>p.at+(i+1)*FIVE_MINUTE_MS)))].sort((a,b)=>a-b);
 const priceMaps=new Map(series.map(s=>[s.symbol,new Map(s.bars.map(b=>[Date.parse(b.timestamp),b]))]));
 let missingMark=false;
 for(const t of markTimes){
  let equity=startingCash;
  for(const p of history){
   if(p.at>=t)continue;
   if(p.exitAt<=t){equity+=p.allocated*p.returnPct/100;continue;}
   const first=priceMaps.get(p.symbol)?.get(p.at),mark=priceMaps.get(p.symbol)?.get(t-FIVE_MINUTE_MS);
   if(!first||!mark){missingMark=true;continue;}
   const slip=costBps/10000;
   equity+=p.allocated*(mark.close*(1-slip)/(first.open*(1+slip))-1);
  }
  markedPeak=Math.max(markedPeak,equity);markedDrawdown=Math.max(markedDrawdown,(markedPeak-equity)/markedPeak*100);
 }
 return {startingCash,filled,closed,unresolved,rejected,endingCash:unresolved?null:cash,netReturnPct:unresolved?null:(cash/startingCash-1)*100,maxRealizedDrawdownPct:unresolved?null:maxRealizedDrawdownPct,maxFiveMinuteDrawdownPct:unresolved||missingMark?null:markedDrawdown,timeline,limitations:"Cash-only long research, fixed 10% starting cash per allocation, maximum five concurrent positions. Five-minute marked drawdown uses observed closes and modeled liquidation friction; intrabar drawdown is unavailable."};
}
