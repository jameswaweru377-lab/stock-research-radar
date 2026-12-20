import {dailyIndicators} from "./daily-indicators";
import type {ChartBar} from "./chart-intervals";

export type ChartDailyRiskReading={session:string;source:string;adx:number|null;atr:number|null;atrPct:number|null};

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
 return {session,source:history.source,adx:value("ADX (14)"),atr:value("ATR (14)"),atrPct:value("ATR %")};
}
