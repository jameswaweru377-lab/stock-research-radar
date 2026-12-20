import {dailyIndicators} from "./daily-indicators";
import type {ChartBar} from "./chart-intervals";

export type ChartDailyRiskReading={session:string;source:string;close:number|null;sma20:number|null;sma50:number|null;adx:number|null;atr:number|null;atrPct:number|null};
type TrendTone="up"|"down"|"neutral";

export function dailyTrendSummary({close,sma20,sma50}:Pick<ChartDailyRiskReading,"close"|"sma20"|"sma50">){
 const relation=(avg:number|null)=>{
  if(close===null||avg===null||!Number.isFinite(close)||!Number.isFinite(avg)||close<=0||avg<=0)return null;
  return Math.abs(close-avg)<1e-8?"at":close>avg?"above":"below";
 };
 const short=relation(sma20),long=relation(sma50);
 const badges:{text:string;tone:TrendTone}[]=[];
 for(const [name,value] of [["Short-term",short],["Longer-term",long]] as const){
  if(!value)continue;
  badges.push({text:name+" "+(value==="above"?"bullish":value==="below"?"bearish":"neutral"),tone:value==="above"?"up":value==="below"?"down":"neutral"});
 }
 let description="Not enough daily history to compare moving averages.";
 if(short&&long)description=short===long
  ?"Price is "+short+" its 20- and 50-day averages."
  :"Price is "+short+" its 20-day average but "+long+" its 50-day average.";
 else if(short||long)description="Price is "+(short??long)+" its "+(short?"20":"50")+"-day average.";
 return {badges,description};
}

/** Use the same completed SIP history and indicator engine as Why is it moving?. */
export function chartDailyRisk(input:unknown,session:string):ChartDailyRiskReading|null{
 if(!input||typeof input!=="object")return null;
 const history=input as {status?:unknown;feed?:unknown;session?:unknown;lastDate?:unknown;source?:unknown;bars?:unknown};
 if(history.status!=="ok"||history.feed!=="sip"||history.session!==session||history.lastDate!==session||
    typeof history.source!=="string"||!history.source.trim()||!Array.isArray(history.bars))return null;
 const bars=history.bars as ChartBar[];
 if(!bars.every(bar=>bar&&typeof bar.timestamp==="string"&&Number.isFinite(Date.parse(bar.timestamp)))||
    bars.at(-1)?.timestamp.slice(0,10)!==session)return null;
 const readings=dailyIndicators(bars);
 const value=(name:string)=>readings.find(reading=>reading.name===name)?.value??null;
 return {session,source:history.source,close:bars.at(-1)?.close??null,sma20:value("SMA 20"),sma50:value("SMA 50"),adx:value("ADX (14)"),atr:value("ATR (14)"),atrPct:value("ATR %")};
}
