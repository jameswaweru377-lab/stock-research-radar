import type {ChartBar} from "../market/chart-intervals";
import type {RiskFlags} from "../market/confirmed-risk";
import type {AlpacaMarketEvidence} from "../market/alpaca";
import type {CopilotEvent} from "./events";
export type CopilotReading={trend?:{ma50:import("../facts/trend").TrendFact;ma200:import("../facts/trend").TrendFact};earnings?:CopilotEvent|null;symbol:string;asOf:string;session:string;flags:RiskFlags;coverage:number|null;spread:{dollars:number;percent:number;asOf:string;source:string;status:string}|null;minuteAtr:number|null;dailyAtr:number|null;hourRange:number|null;minuteSource:string|null;dailySource:string|null;minuteAsOf:string|null;dailyAsOf:string|null;events:CopilotEvent[];eventWarning:string|null;relativeVolume:number|null;openingHigh:number|null;openingLow:number|null;vwapDistance:number|null;vwap:number|null;previous:{high:number;low:number;close:number;date:string}|null;premarket:{high:number;low:number;asOf:string}|null;minuteBars:ChartBar[]};
export function atr14(bars:readonly ChartBar[]){
 if(bars.length<15)return null;
 let value=0;
 for(let i=1;i<bars.length;i++){const b=bars[i],p=bars[i-1].close,tr=Math.max(b.high-b.low,Math.abs(b.high-p),Math.abs(b.low-p));if(!Number.isFinite(tr)||tr<0)return null;if(i<=14){value+=tr;if(i===14)value/=14;}else value=(value*13+tr)/14;}
 return value;
}
export function completeMinutes(bars:readonly ChartBar[],now:number){
 const sorted=bars.filter(b=>Date.parse(b.timestamp)+60000<=now&&b.volume>0&&[b.open,b.high,b.low,b.close].every(n=>Number.isFinite(n)&&n>0)).slice(-1000);
 let start=sorted.length-1;while(start>0&&Date.parse(sorted[start].timestamp)-Date.parse(sorted[start-1].timestamp)===60000)start--;
 return sorted.slice(Math.max(0,start));
}
export function averageHourRange(bars:readonly ChartBar[]){
 const ranges:number[]=[];for(let end=bars.length;end>=60;end-=60){const rows=bars.slice(end-60,end);ranges.push(Math.max(...rows.map(b=>b.high))-Math.min(...rows.map(b=>b.low)));}
 return ranges.length?ranges.reduce((a,b)=>a+b,0)/ranges.length:null;
}
export function spreadReading(evidence:AlpacaMarketEvidence|undefined){
 const q=evidence?.latestQuote;if(!q||q.bid===null||q.ask===null||q.ask<q.bid||q.bid<=0||q.spread===null||q.spreadPercent===null)return null;
 return {dollars:q.spread,percent:q.spreadPercent,asOf:q.asOf,source:evidence!.source,status:q.status};
}
export function moment(flags:RiskFlags,session:string,event:string|null){
 if(event||[flags.C,flags.F].some(x=>x===true))return {tone:"🔴",label:"Extra caution",reason:event??"At least one confirmed risk observation is active."};
 if(session!=="regular"||[flags.C,flags.F].some(x=>x===null))return {tone:"🟡",label:"Unclear",reason:session!=="regular"?"Outside the regular US session. Risk study does not apply here.":"Some risk readings are unavailable."};
 return {tone:"🟢",label:"No measured warning",reason:"None of the two risk observations is active. This does not make the moment safe."};
}
export function hypotheticalExit(shares:number,price:number,typicalMove:number|null){
 if(!Number.isFinite(shares)||shares<=0||shares>1e9||!Number.isFinite(price)||price<=0||price>1e9||typicalMove===null||!Number.isFinite(typicalMove)||typicalMove<=0||typicalMove*1.5>=price)return null;
 const distance=1.5*typicalMove;return {exit:price-distance,loss:shares*distance};
}
