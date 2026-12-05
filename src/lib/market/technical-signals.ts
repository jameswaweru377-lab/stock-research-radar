import type {ChartBar} from "./chart-intervals";
import {analyzeChart} from "./chart-analysis";
import {atr,ema,macd,rsi} from "./chart-tools";
import {anchoredVwap,directionalMovement,onBalanceVolume,supertrend,rsiDivergence,bollingerSqueeze,TECHNICAL_CALCULATION_VERSION} from "./technical-indicators";

export type Direction="bullish"|"bearish";
export type Position="flat"|"long"|"short";
export type SignalStage="none"|"early"|"developing"|"confirmed"|"strong";
export type SignalAction="BUY"|"SELL"|"SHORT"|"COVER";
export const signalStage=(score:number,gatesPassed:boolean):SignalStage=>!Number.isFinite(score)||score<40?"none":score<55?"early":score<70||!gatesPassed?"developing":score<85?"confirmed":"strong";
export const actionFor=(direction:Direction,position:Position):SignalAction|null=>direction==="bullish"?(position==="short"?"COVER":position==="flat"?"BUY":null):(position==="long"?"SELL":position==="flat"?"SHORT":null);
/** A snapshot can describe a setup, but only eligible confirmed stages have action semantics. */
export const confirmedAction=(direction:Direction,position:Position,stage:SignalStage,gatesPassed:boolean):SignalAction|null=>gatesPassed&&(stage==="confirmed"||stage==="strong")?actionFor(direction,position):null;
type Evidence={category:"trend"|"momentum"|"volume"|"structure"|"vwap"|"risk";points:number;reason:string};
export type DailyClose={sessionDate:string;close:number};
export type TechnicalSignalInput={priorDailyCloses?:DailyClose[];bars:ChartBar[];observedAt:string;position:Position;feed:"iex"|"sip"|"delayed-sip"|"unknown";spreadBps:number|null;sessionStart:string;halted?:boolean};
const valid=(b:ChartBar)=>Number.isFinite(Date.parse(b.timestamp))&&[b.open,b.high,b.low,b.close,b.volume].every(Number.isFinite)&&b.low>0&&b.low<=Math.min(b.open,b.close)&&b.high>=Math.max(b.open,b.close)&&b.volume>=0;
const MINUTE=60_000;
/** Source timestamps are minute opens. Incomplete or gapped buckets are omitted. */
export function aggregateCompletedMinutes(bars:ChartBar[],minutes:number):ChartBar[]{
 if(!Number.isInteger(minutes)||minutes<1)return [];
 const buckets=new Map<number,ChartBar[]>();
 for(const b of bars){if(!valid(b))return [];const t=Date.parse(b.timestamp),k=Math.floor(t/(minutes*MINUTE))*minutes*MINUTE;const group=buckets.get(k)??[];group.push(b);buckets.set(k,group);}
 return Array.from(buckets).sort((a,b)=>a[0]-b[0]).flatMap(([t,group])=>{
  if(group.length!==minutes||group.some((b,i)=>Date.parse(b.timestamp)!==t+i*MINUTE))return [];
  return [{timestamp:new Date(t).toISOString(),open:group[0].open,high:Math.max(...group.map(b=>b.high)),low:Math.min(...group.map(b=>b.low)),close:group.at(-1)!.close,volume:group.reduce((sum,b)=>sum+b.volume,0)}];
 });
}
function context(bars:ChartBar[]):Direction|"neutral"|"unknown"{
 if(bars.length<5)return "unknown";
 const values=bars.map(b=>b.close),fast=ema(values,3).at(-1)!,slow=ema(values,5).at(-1)!;
 return fast>slow&&values.at(-1)!>slow?"bullish":fast<slow&&values.at(-1)!<slow?"bearish":"neutral";
}
/** Prior completed daily closes only; never treat the current session as closed. */
export function dailyTrendContext(closes:DailyClose[],sessionDate:string):Direction|"neutral"|"unknown"{
 const seen=new Set<string>();const values:number[]=[];
 for(const row of [...closes].sort((a,b)=>a.sessionDate.localeCompare(b.sessionDate))){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(row.sessionDate)||row.sessionDate>=sessionDate)continue;
  const date=Date.parse(row.sessionDate+"T00:00:00Z");if(!Number.isFinite(date)||new Date(date).toISOString().slice(0,10)!==row.sessionDate)return "unknown";
  if(seen.has(row.sessionDate)||!Number.isFinite(row.close)||row.close<=0)return "unknown";
  seen.add(row.sessionDate);values.push(row.close);
 }
 if(values.length<5)return "unknown";
 const fast=ema(values,3).at(-1)!,slow=ema(values,5).at(-1)!;
 return fast>slow&&values.at(-1)!>slow?"bullish":fast<slow&&values.at(-1)!<slow?"bearish":"neutral";
}
/** A deterministic, research-only signal. No provider calls, position mutations or orders. */
export function assessTechnicalSignal(input:TechnicalSignalInput){
 const now=Date.parse(input.observedAt),start=Date.parse(input.sessionStart);
 const bars=input.bars.filter(b=>Date.parse(b.timestamp)+MINUTE<=now);
 const last=bars.at(-1),asOf=last?.timestamp??null;
 const prerequisites:string[]=[];
 if(!Number.isFinite(now)||!Number.isFinite(start)||bars.length<60||input.bars.some((b,i)=>!valid(b)||(i>0&&Date.parse(b.timestamp)<=Date.parse(input.bars[i-1].timestamp))))prerequisites.push("At least 60 ordered closed minute candles required");
 if(input.feed==="unknown")prerequisites.push("Market-data feed unavailable or unknown");
 if(input.feed==="delayed-sip")prerequisites.push("Delayed feed cannot confirm a live setup");
 if(!last||now-Date.parse(last.timestamp)>120_000)prerequisites.push("Latest closed minute is stale");
 if(input.spreadBps===null||!Number.isFinite(input.spreadBps)||input.spreadBps<0||input.spreadBps>100)prerequisites.push("Spread unavailable or above 100 bps");
 if(input.halted)prerequisites.push("Trading halted");
 const session=bars.filter(b=>Date.parse(b.timestamp)>=start);
 const fullSession=session.length>0&&Date.parse(session[0].timestamp)===start&&session.every((b,i)=>Date.parse(b.timestamp)===start+i*MINUTE);
 if(!fullSession)prerequisites.push("Complete session VWAP history unavailable");
 const five=context(aggregateCompletedMinutes(session,5)),fifteen=context(aggregateCompletedMinutes(session,15)),hour=context(aggregateCompletedMinutes(session,60));
 const timeframes={fiveMinute:five,fifteenMinute:fifteen,hourly:hour,daily:dailyTrendContext(input.priorDailyCloses??[],input.sessionStart.slice(0,10))};
 const empty={version:TECHNICAL_CALCULATION_VERSION+"-episode-v2",asOf,timeframes,bullishScore:0,bearishScore:0,direction:null,action:null,stage:"none" as SignalStage,evidence:[] as Evidence[],gates:{passed:false,reasons:prerequisites},downsideRisk:[] as string[],invalidation:null as number|null};
 if(!last||bars.length<60||prerequisites[0]==="At least 60 ordered closed minute candles required")return empty;
 const closes=bars.map(b=>b.close),analysis=analyzeChart(bars,true,false),price=last.close;
 const fast=ema(closes,20).at(-1),slow=ema(closes,50).at(-1),momentum=rsi(closes).at(-1),hist=macd(closes).histogram.at(-1);
 const dmi=directionalMovement(bars),trend=supertrend(bars).direction.at(-1),obv=onBalanceVolume(bars),vol=analysis.indicators.relativeVolume;
 const vwap=fullSession?anchoredVwap(session,0).at(-1):null,range=atr(bars).at(-1);
 const adx=dmi.adx.at(-1),plus=dmi.plusDI.at(-1),minus=dmi.minusDI.at(-1);
 const divergence=rsiDivergence(bars).filter(e=>e.detectedIndex>=bars.length-5);
 // Latest squeeze state needs only two full bandwidth baselines.
 const squeeze=bollingerSqueeze(bars.slice(-121)).at(-1);
 const scoreDirection=(direction:Direction)=>{
  const up=direction==="bullish",evidence:Evidence[]=[];
  const add=(category:Evidence["category"],points:number,reason:string,condition:unknown)=>{if(condition)evidence.push({category,points,reason});};
  const side=(a:number|null|undefined,b:number|null|undefined)=>a!=null&&b!=null&&(up?a>b:a<b);
  add("trend",8,"EMA 20 / 50 alignment",side(fast,slow));
  add("trend",6,"Supertrend alignment",trend===direction);
  add("trend",6,"ADX / DMI trend confirmation",adx!=null&&adx>=20&&side(plus,minus));
  add("momentum",8,"RSI directional range",momentum!=null&&(up?momentum>=52&&momentum<=72:momentum<=48&&momentum>=28));
  add("momentum",7,"MACD histogram direction",side(hist,0));
  add("volume",8,"Relative volume expansion",vol!=null&&vol>=1.2);
  add("volume",12,"OBV directional confirmation",side(obv.at(-1),obv.at(-6)));
  add("structure",10,"Confirmed structure event",analysis.events.some(e=>e.direction===direction&&["BOS","CHoCH","Liquidity sweep"].includes(e.kind)));
  add("structure",5,"Confirmed divergence or squeeze release",divergence.some(e=>e.kind.endsWith(direction))||squeeze?.direction===direction);
  add("vwap",15,"Price relative to estimated session VWAP",side(price,vwap));
  add("risk",15,"Known spread and ATR allow a risk reference",range!=null&&range>0&&input.spreadBps!=null&&input.spreadBps>=0&&input.spreadBps<=100);
  return {evidence,score:evidence.reduce((sum,e)=>sum+e.points,0)};
 };
 const bull=scoreDirection("bullish"),bear=scoreDirection("bearish"),direction:Direction|null=bull.score===bear.score?null:bull.score>bear.score?"bullish":"bearish";
 const winner=direction==="bullish"?bull:bear;
 const reasons=[...prerequisites];
 if(!direction||five!==direction)reasons.push("Five-minute confirmation missing");
 if(!direction||fifteen!==direction)reasons.push("Fifteen-minute alignment missing");
 if(!range||range<=0)reasons.push("ATR invalidation unavailable");
 if(Math.abs(bull.score-bear.score)<20)reasons.push("Directional evidence margin below 20 points");
 if(vol==null||vol<1.2)reasons.push("Relative volume expansion missing");
 if(direction&&!(direction==="bullish"?hist!=null&&hist>0&&momentum!=null&&momentum>=52&&momentum<=72:hist!=null&&hist<0&&momentum!=null&&momentum>=28&&momentum<=48))reasons.push("Momentum confirmation missing or overextended");
 if(range!=null&&input.spreadBps!=null&&range/price*10000*2<input.spreadBps*2)reasons.push("Volatility too small relative to spread");
 const passed=!reasons.length;
 const stage=direction?signalStage(winner.score,passed):"none";
 const downsideRisk=[...bear.evidence.filter(e=>e.category!=="risk").map(e=>e.reason),...(divergence.some(e=>e.kind==="regular-bearish")?["Confirmed bearish RSI divergence"]:[])];
 return {...empty,bullishScore:bull.score,bearishScore:bear.score,direction,action:direction?confirmedAction(direction,input.position,stage,passed):null,stage,evidence:direction?winner.evidence:[],gates:{passed,reasons},downsideRisk,invalidation:direction&&range!=null&&range>0?(direction==="bullish"?Math.max(0,price-Math.max(range*2,price*(input.spreadBps??0)/10000*2)):price+Math.max(range*2,price*(input.spreadBps??0)/10000*2)):null};
}
