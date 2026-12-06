import type {ChartBar} from "./chart-intervals";
import {assessFiveMinute,validFiveMinuteBar,FIVE_MINUTE_MS,type FiveMinuteModel,type FiveMinuteSetup} from "./technical-five-minute";
export type Mover={symbol:string;movePct:number;relativeVolume:number;turnover:number;rankScore:number};
/** Point-in-time only. Requires the actual first regular-session bucket and latest closed observation. */
export function detectMover(symbol:string,bars:ChartBar[],sessionStart:number,observedAt:number):Mover|null{
 const closed=bars.filter(b=>Date.parse(b.timestamp)+FIVE_MINUTE_MS<=observedAt);
 const last=closed.at(-1),tail=closed.slice(-6);
 if(!last||closed.length<7||Date.parse(closed[0].timestamp)!==sessionStart||Date.parse(last.timestamp)+FIVE_MINUTE_MS!==observedAt||closed.some((b,i)=>!validFiveMinuteBar(b)||(i>0&&Date.parse(b.timestamp)<=Date.parse(closed[i-1].timestamp)))||tail.some((b,i)=>i>0&&Date.parse(b.timestamp)-Date.parse(tail[i-1].timestamp)!==FIVE_MINUTE_MS))return null;
 const movePct=(last.close/closed[0].open-1)*100;
 const baseline=tail.slice(0,-1).reduce((n,b)=>n+b.volume,0)/5,relativeVolume=last.volume/baseline;
 const turnover=tail.reduce((n,b)=>n+b.close*b.volume,0)/tail.length;
 if(Math.abs(movePct)<3||relativeVolume<1.2||turnover<50000)return null;
 return {symbol,movePct,relativeVolume,turnover,rankScore:Math.abs(movePct)*Math.min(relativeVolume,3)};
}
export type MoverSignal={symbol:string;at:number;setup:FiveMinuteSetup;movePct:number;rankScore:number};
export type SessionSeries={symbol:string;bars:ChartBar[]};
/** Select the five highest observable movers per decision time. No future return or final daily rank used. */
export function moverSignals(series:SessionSeries[],sessionStart:number,sessionEnd:number,model:"mover-reversal"|"mover-breakout",horizon=6,spreadBps=20):MoverSignal[]{
 const events:MoverSignal[]=[];const next=new Map<string,number>();
 for(let at=sessionStart+16*FIVE_MINUTE_MS;at+(horizon*FIVE_MINUTE_MS)<=sessionEnd;at+=FIVE_MINUTE_MS){
  const movers=series.flatMap(s=>{const m=detectMover(s.symbol,s.bars,sessionStart,at);return m?[{...m,bars:s.bars.filter(b=>Date.parse(b.timestamp)+FIVE_MINUTE_MS<=at)}]:[];}).sort((a,b)=>b.rankScore-a.rankScore||a.symbol.localeCompare(b.symbol)).slice(0,5);
  for(const m of movers){
   if(at<(next.get(m.symbol)??0))continue;
   const kind:FiveMinuteModel=model==="mover-reversal"?"range-reversal":"structure-breakout";
   const setup=assessFiveMinute(m.bars,kind,spreadBps);
   if(!setup)continue;
   const aligned=(m.movePct>0)===(setup.direction==="bullish");
   if(model==="mover-reversal"?aligned:!aligned)continue;
   events.push({symbol:m.symbol,at,setup,movePct:m.movePct,rankScore:m.rankScore});
   next.set(m.symbol,at+(horizon+1)*FIVE_MINUTE_MS);
  }
 }
 return events;
}
export type CostScenario={spreadBps:number;slippageBps:number;feeBps:number};
export const modeledCostBps=(c:CostScenario)=>c.spreadBps/2+c.slippageBps+c.feeBps;
export type MoverOutcome={status:"closed";returnPct:number;exitAt:number}|{status:"not-filled"|"unresolved"};
/** Sequential observed bucket execution, no future-data preselection. Missing bar after fill is unresolved. */
export function observeMoverOutcome(signal:MoverSignal,bars:ChartBar[],horizon:number,costBps:number):MoverOutcome{
 if(!Number.isInteger(horizon)||horizon<1||horizon>78||!Number.isFinite(costBps)||costBps<0||costBps>100||!Number.isFinite(signal.at)||![signal.setup.stop,signal.setup.target].every(v=>Number.isFinite(v)&&v>0))return {status:"unresolved"};
 const map=new Map(bars.map(b=>[Date.parse(b.timestamp),b]));
 const entryBar=map.get(signal.at);
 if(!entryBar||!validFiveMinuteBar(entryBar))return {status:"not-filled"};
 const side=signal.setup.direction==="bullish"?1:-1,open=entryBar.open,slip=costBps/10000;
 if(side*(open-signal.setup.stop)<=0||side*(signal.setup.target-open)<=0)return {status:"not-filled"};
 const entry=open*(1+side*slip);
 for(let i=0;i<horizon;i++){
  const t=signal.at+i*FIVE_MINUTE_MS,b=map.get(t);
  if(!b||!validFiveMinuteBar(b))return {status:"unresolved"};
  let exit:number|null=null;
  if(side===1?b.low<=signal.setup.stop:b.high>=signal.setup.stop)exit=side===1?Math.min(b.open,signal.setup.stop):Math.max(b.open,signal.setup.stop);
  else if(side===1?b.high>=signal.setup.target:b.low<=signal.setup.target)exit=signal.setup.target;
  else if(i===horizon-1)exit=b.close;
  if(exit!==null)return {status:"closed",returnPct:side*(exit*(1-side*slip)-entry)/entry*100,exitAt:t+FIVE_MINUTE_MS};
 }
 return {status:"unresolved"};
}
