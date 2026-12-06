import {advanceEpisode,initialEpisodeState} from "./technical-episodes";
import type {ChartBar} from "./chart-intervals";
import {assessTechnicalSignal,type Direction,type SignalStage} from "./technical-signals";
export const TECHNICAL_HORIZONS=[5,15,30,60,120] as const;
export type Outcome={entryAt:string;exitAt:string;entryPrice:number;exitPrice:number;exitReason:"stop"|"target"|"horizon";netReturnPct:number};
/** Strict contiguous-minute replay, next open entry, adverse cost, stop-first if both touched. */
export function simulateTechnicalOutcome(bars:ChartBar[],signalIndex:number,direction:Direction,stop:number,target:number,horizon:number,costBpsPerSide:number):Outcome|null{
 if(!Number.isInteger(signalIndex)||signalIndex<0||!Number.isInteger(horizon)||horizon<1||!Number.isFinite(costBpsPerSide)||costBpsPerSide<0||costBpsPerSide>100||![stop,target].every(v=>Number.isFinite(v)&&v>0))return null;
 const window=bars.slice(signalIndex,signalIndex+horizon+1);
 if(window.length!==horizon+1||window.some((b,i)=>![b.open,b.high,b.low,b.close].every(v=>Number.isFinite(v)&&v>0)||b.high<Math.max(b.open,b.close)||b.low>Math.min(b.open,b.close)||!Number.isFinite(Date.parse(b.timestamp))||(i>0&&Date.parse(b.timestamp)-Date.parse(window[i-1].timestamp)!==60_000)))return null;
 const up=direction==="bullish",open=window[1].open,slip=costBpsPerSide/10000;
 if(up?!(stop<open&&target>open):!(target<open&&stop>open))return null;
 const entry=open*(up?1+slip:1-slip);
 let exitAt=window.at(-1)!.timestamp,exitPrice=window.at(-1)!.close,exitReason:Outcome["exitReason"]="horizon";
 for(const b of window.slice(1)){
  if(up?b.low<=stop:b.high>=stop){exitPrice=up?Math.min(stop,b.open):Math.max(stop,b.open);exitReason="stop";exitAt=b.timestamp;break;}
  if(up?b.high>=target:b.low<=target){exitPrice=target;exitReason="target";exitAt=b.timestamp;break;}
 }
 exitPrice*=up?1-slip:1+slip;
 return {entryAt:window[1].timestamp,exitAt,entryPrice:entry,exitPrice,exitReason,netReturnPct:(up?exitPrice-entry:entry-exitPrice)/entry*100};
}
export function qualifiesTechnicalResearch(metrics:{observations:number;expectancyPct:number|null;profitFactor:number|null}){
 return metrics.observations>=100&&metrics.expectancyPct!==null&&metrics.expectancyPct>0&&metrics.profitFactor!==null&&metrics.profitFactor>1.2;
}
export type ResearchAuditRecord={id:string;symbol:string;sessionStart:string;detectedAt:string;stage:SignalStage;modelAssumedSpreadBps:number|null;signal:ReturnType<typeof assessTechnicalSignal>;outcomes:Record<string,Outcome|null>};
/** Offline only. One hypothetical entry per confirmed episode; no provider/database calls. */
export function replayTechnicalSession(bars:ChartBar[],options:{symbol:string;sessionStart:string;feed:"iex"|"sip";assumedSpreadBps:number|null;costBpsPerSide:number}):ResearchAuditRecord[]{
 const result:ResearchAuditRecord[]=[];let state=initialEpisodeState();
 // A bounded single session, with strictly chronological input.
 if(bars.length>390||bars.some((b,i)=>!Number.isFinite(Date.parse(b.timestamp))||(i>0&&Date.parse(b.timestamp)<=Date.parse(bars[i-1].timestamp))))return result;
 for(let i=59;i<bars.length;i++){
  const detectedAt=new Date(Date.parse(bars[i].timestamp)+60_000).toISOString();
  const signal=assessTechnicalSignal({bars:bars.slice(0,i+1),observedAt:detectedAt,position:"flat",feed:options.feed,spreadBps:options.assumedSpreadBps,sessionStart:options.sessionStart});
  const lifecycle=advanceEpisode(state,{at:Date.parse(detectedAt),direction:signal.direction,stage:signal.stage,price:bars[i].close,invalidation:signal.invalidation,eligible:signal.gates.passed});
  state=lifecycle.state;
  const entry=lifecycle.events.find(e=>e.kind==="entry");
  if(!entry||!signal.direction)continue;
  const risk=Math.abs(bars[i].close-entry.invalidation),target=bars[i].close+(signal.direction==="bullish"?1:-1)*2*risk;
  const outcomes=Object.fromEntries(TECHNICAL_HORIZONS.map(h=>[String(h),simulateTechnicalOutcome(bars,i,signal.direction!,entry.invalidation,target,h,options.costBpsPerSide)]));
  result.push({id:[options.symbol,signal.version,entry.episodeId].join(":"),symbol:options.symbol,sessionStart:options.sessionStart,detectedAt,stage:entry.stage,modelAssumedSpreadBps:options.assumedSpreadBps,signal,outcomes});
 }
 return result;
}
