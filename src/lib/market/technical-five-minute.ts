import type {ChartBar} from "./chart-intervals";
import type {Direction} from "./technical-signals";
import {atr} from "./chart-tools";
export const FIVE_MINUTE_VERSION="five-minute-research-v1";
export const FIVE_MINUTE_MS=300_000;
export type FiveMinuteModel="momentum-baseline"|"structure-breakout"|"trend-pullback"|"range-reversal"|"opening-range-breakout"|"relative-strength-breakout";
export type FiveMinuteSetup={direction:Direction;stop:number;target:number;fast:boolean;profile:"liquid"|"thin"};
export const validFiveMinuteBar=(b:ChartBar)=>Number.isFinite(Date.parse(b.timestamp))&&Date.parse(b.timestamp)%FIVE_MINUTE_MS===0&&[b.open,b.high,b.low,b.close,b.volume].every(Number.isFinite)&&b.low>0&&b.low<=Math.min(b.open,b.close)&&b.high>=Math.max(b.open,b.close)&&b.volume>0;
/** Native observed 5-minute OHLCV, not synthetic fills. Only contiguous closed history is used. */
export function assessFiveMinute(bars:ChartBar[],model:FiveMinuteModel,spreadBps:number,benchmark:ChartBar[]=[]):FiveMinuteSetup|null{
 const history=bars.slice(-16),last=history.at(-1);
 if(history.length<16||!last||history.some((b,i)=>!validFiveMinuteBar(b)||(i>0&&Date.parse(b.timestamp)-Date.parse(history[i-1].timestamp)!==FIVE_MINUTE_MS))||!Number.isFinite(spreadBps)||spreadBps<0)return null;
 const range=atr(history).at(-1);if(!range||range<=0)return null;
 const prior=history.slice(-13,-1),previous=prior.at(-1)!,top=Math.max(...prior.map(b=>b.high)),bottom=Math.min(...prior.map(b=>b.low));
 const turnover=prior.reduce((sum,b)=>sum+b.close*b.volume,0)/prior.length;
 const profile=turnover>=500000?"liquid":turnover>=50000?"thin":null;
 if(!profile||spreadBps>(profile==="thin"?35:25))return null;
 const priorVolume=prior.reduce((sum,b)=>sum+b.volume,0)/prior.length,relative=last.volume/priorVolume;
 const fast=range/last.close>=.003||Math.abs(last.close/prior[0].open-1)>=.03;
 const momentum=last.close-history.at(-4)!.close,drift=previous.close-prior[0].close;
 const location=(last.close-last.low)/Math.max(last.high-last.low,Number.EPSILON);
 let direction:Direction|null=null;
 if(model==="momentum-baseline")direction=momentum>0?"bullish":momentum<0?"bearish":null;
 if(model==="structure-breakout"||model==="relative-strength-breakout"){
  if(relative>=(profile==="thin"?1.5:1.2)){
   if(last.close>top&&last.close-top<=1.5*range&&location>=.65)direction="bullish";
   if(last.close<bottom&&bottom-last.close<=1.5*range&&location<=.35)direction="bearish";
  }
 }
 if(model==="trend-pullback"){
  const mean=prior.slice(-5).reduce((sum,b)=>sum+b.close,0)/5;
  if(relative>=1&&Math.abs(drift)>=range){
   if(drift>0&&previous.low<=mean&&previous.close>=mean-range*.5&&last.close>previous.high&&last.close-mean<=2*range&&location>=.6)direction="bullish";
   if(drift<0&&previous.high>=mean&&previous.close<=mean+range*.5&&last.close<previous.low&&mean-last.close<=2*range&&location<=.4)direction="bearish";
  }
 }
 if(model==="range-reversal"){
  const pre=history.slice(-14,-2),ceiling=Math.max(...pre.map(b=>b.high)),floor=Math.min(...pre.map(b=>b.low));
  if(relative>=1){
   if(previous.low<floor&&previous.close>floor&&last.close>previous.high&&last.close-floor<=2.5*range&&location>=.6)direction="bullish";
   if(previous.high>ceiling&&previous.close<ceiling&&last.close<previous.low&&ceiling-last.close<=2.5*range&&location<=.4)direction="bearish";
  }
 }
 if(model==="opening-range-breakout"){
  const opening=bars.slice(0,6),first=opening[0];
  // Opening range must start at the actual US regular open; no reconstruction from a late first print.
  const minute=new Date(first.timestamp).getUTCHours()*60+new Date(first.timestamp).getUTCMinutes();
  if(![810,870].includes(minute)||opening.some((b,i)=>!validFiveMinuteBar(b)||Date.parse(b.timestamp)!==Date.parse(first.timestamp)+i*FIVE_MINUTE_MS))return null;
  const upper=Math.max(...opening.map(b=>b.high)),lower=Math.min(...opening.map(b=>b.low));
  const elapsed=(Date.parse(last.timestamp)-Date.parse(first.timestamp))/FIVE_MINUTE_MS;
  if(elapsed<=36&&relative>=(profile==="thin"?1.5:1.2)){
   if(previous.close<=upper&&last.close>upper&&last.close-upper<=1.5*range&&location>=.65)direction="bullish";
   if(previous.close>=lower&&last.close<lower&&lower-last.close<=1.5*range&&location<=.35)direction="bearish";
  }
 }
 if(!direction)return null;
 if(model==="relative-strength-breakout"){
  const market=benchmark.filter(b=>Date.parse(b.timestamp)<=Date.parse(last.timestamp)).slice(-4);
  if(market.length!==4||market.some((b,i)=>!validFiveMinuteBar(b)||Date.parse(b.timestamp)!==Date.parse(history.slice(-4)[i].timestamp)))return null;
  const marketMove=market.at(-1)!.close/market[0].close-1,stockMove=last.close/history.at(-4)!.close-1;
  const side=direction==="bullish"?1:-1;
  // Require independently observed market direction and stock-relative strength.
  if(side*marketMove<=0||side*(stockMove-marketMove)<.0025||!fast)return null;
  // Twice the stressed round-trip friction, fixed before looking at the new cohort.
  if(1.5*range/last.close<.01)return null;
 }
 const risk=1.5*range,side=direction==="bullish"?1:-1;
 if(risk/last.close*10000<Math.max(25,spreadBps*2))return null;
 const stop=last.close-side*risk,target=last.close+side*2*risk;
 if(stop<=0||target<=0)return null;
 return {direction,stop,target,fast,profile};
}
export type FiveMinuteOutcome={netReturnPct:number;exitAt:string;reason:"stop"|"target"|"horizon"};
/** Conservative next observed bucket open; require exact consecutive future buckets and charge costs. */
export function simulateFiveMinute(bars:ChartBar[],index:number,setup:FiveMinuteSetup,horizon:number,costBps:number):FiveMinuteOutcome|null{
 if(!Number.isInteger(index)||index<0||!Number.isInteger(horizon)||horizon<1||!Number.isFinite(costBps)||costBps<0||costBps>100)return null;
 const window=bars.slice(index,index+horizon+1);
 if(window.length!==horizon+1||window.some((b,i)=>!validFiveMinuteBar(b)||(i>0&&Date.parse(b.timestamp)-Date.parse(window[i-1].timestamp)!==FIVE_MINUTE_MS)))return null;
 const side=setup.direction==="bullish"?1:-1,open=window[1].open,slip=costBps/10000;
 if(side*(open-setup.stop)<=0||side*(setup.target-open)<=0)return null;
 const entry=open*(1+side*slip);
 let exit=window.at(-1)!.close,exitAt=window.at(-1)!.timestamp,reason:FiveMinuteOutcome["reason"]="horizon";
 for(const b of window.slice(1)){
  if(side===1?b.low<=setup.stop:b.high>=setup.stop){exit=side===1?Math.min(b.open,setup.stop):Math.max(b.open,setup.stop);exitAt=b.timestamp;reason="stop";break;}
  if(side===1?b.high>=setup.target:b.low<=setup.target){exit=setup.target;exitAt=b.timestamp;reason="target";break;}
 }
 return {netReturnPct:side*(exit*(1-side*slip)-entry)/entry*100,exitAt,reason};
}
export type FiveMinuteEntry={at:string;setup:FiveMinuteSetup;outcome:FiveMinuteOutcome|null};
export function replayFiveMinute(bars:ChartBar[],model:FiveMinuteModel,horizon:number,costBps:number,spreadBps=20,benchmark:ChartBar[]=[]):FiveMinuteEntry[]{
 if(bars.length>78||bars.some((b,i)=>!validFiveMinuteBar(b)||(i>0&&Date.parse(b.timestamp)<=Date.parse(bars[i-1].timestamp))))return [];
 const entries:FiveMinuteEntry[]=[];let nextAt=-Infinity;
 for(let i=15;i<bars.length;i++){
  const now=Date.parse(bars[i].timestamp)+FIVE_MINUTE_MS;if(now<nextAt)continue;
  const setup=assessFiveMinute(bars.slice(0,i+1),model,spreadBps,benchmark);if(!setup)continue;
  const outcome=simulateFiveMinute(bars,i,setup,horizon,costBps);entries.push({at:new Date(now).toISOString(),setup,outcome});
  // Reserve the full planned horizon even if the simulated stop or target is touched early.
  nextAt=now+(horizon+1)*FIVE_MINUTE_MS;
 }
 return entries;
}
