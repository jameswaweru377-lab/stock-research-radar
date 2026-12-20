import type {ChartBar} from "../market/chart-intervals";
import type {RiskFlags} from "../market/confirmed-risk";
import type {AlpacaMarketEvidence} from "../market/alpaca";
import type {CopilotEvent} from "./events";
export type CopilotReading={live?:{price:number;asOf:string}|null;
 /** Change over the last 21 trading days from daily closes (about a month). */
 pastMonth?:import("../facts/trend").TrendFact;trend?:{ma50:import("../facts/trend").TrendFact;ma200:import("../facts/trend").TrendFact};earnings?:CopilotEvent|null;symbol:string;asOf:string;session:string;flags:RiskFlags;coverage:number|null;spread:{dollars:number;percent:number;asOf:string;source:string;status:string}|null;minuteAtr:number|null;dailyAtr:number|null;hourRange:number|null;minuteSource:string|null;dailySource:string|null;minuteAsOf:string|null;dailyAsOf:string|null;events:CopilotEvent[];eventWarning:string|null;relativeVolume:number|null;openingHigh:number|null;openingLow:number|null;vwapDistance:number|null;vwap:number|null;previous:{high:number;low:number;close:number;date:string}|null;premarket:{high:number;low:number;asOf:string}|null;minuteBars:ChartBar[];
 /** Set when the typical hourly move comes from an earlier, completed session (YYYY-MM-DD). */
 hourRangeSession?:string|null;
 riskAvailability?:{opening:string;sharpDrop:string;asOf:string|null};
 /** Price to start the calculator with when there is no live or minute price. */
 lastPrice?:{price:number;kind:"delayed"|"close"}|null};
export function atr14(bars:readonly ChartBar[]){
 if(bars.length<15)return null;
 let value=0;
 for(let i=1;i<bars.length;i++){const b=bars[i],p=bars[i-1].close,tr=Math.max(b.high-b.low,Math.abs(b.high-p),Math.abs(b.low-p));if(!Number.isFinite(tr)||tr<0)return null;if(i<=14){value+=tr;if(i===14)value/=14;}else value=(value*13+tr)/14;}
 return value;
}
/** Closed, valid regular-session minutes that actually traded, oldest first.
 * Thin stocks skip minutes with no trade (as on any 1-minute chart); requiring an
 * unbroken run of minutes left most small caps with no data at all. */
export function completeMinutes(bars:readonly ChartBar[],now:number){
 return bars.filter(b=>Date.parse(b.timestamp)+60000<=now&&b.volume>0&&[b.open,b.high,b.low,b.close].every(n=>Number.isFinite(n)&&n>0))
  .sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp)).slice(-1000);
}
/** Average high-to-low range over whole clock hours, counted back from the latest closed minute. */
export function averageHourRange(bars:readonly ChartBar[]){
 if(!bars.length)return null;
 const times=bars.map(b=>Date.parse(b.timestamp)),first=times[0],end=times.at(-1)!+60000,ranges:number[]=[];
 for(let stop=end;stop-3600000>=first;stop-=3600000){
  const rows=bars.filter((_,i)=>times[i]>=stop-3600000&&times[i]<stop);
  if(rows.length)ranges.push(Math.max(...rows.map(b=>b.high))-Math.min(...rows.map(b=>b.low)));
 }
 return ranges.length?ranges.reduce((a,b)=>a+b,0)/ranges.length:null;
}
export function spreadReading(evidence:AlpacaMarketEvidence|undefined){
 const q=evidence?.latestQuote;if(!q||q.bid===null||q.ask===null||q.ask<q.bid||q.bid<=0||q.spread===null||q.spreadPercent===null)return null;
 return {dollars:q.spread,percent:q.spreadPercent,asOf:q.asOf,source:evidence!.source,status:q.status};
}
/** Which exchanges a spread covers. A cheap/expensive verdict needs all of them: one exchange's quote can swing widely. */
export function spreadView(spread:NonNullable<CopilotReading["spread"]>){
 const all=spread.source.includes("consolidated"),current=spread.status==="current";
 const coverage=all?"All exchanges, 15 min delayed":spread.source.includes("IEX")?"IEX, one exchange":"Overnight, indicative";
 const verdict=!all||!current?null:spread.percent<=.05?"Very cheap":spread.percent<=.25?"OK":"Expensive";
 return {coverage:coverage+(current?"":" · old quote"),verdict};
}
export const sessionDay=(date:string)=>new Intl.DateTimeFormat("en-GB",{timeZone:"UTC",weekday:"short",day:"numeric",month:"short"}).format(new Date(date+"T12:00:00Z")).replace(",","");
/** One slow download leaves a refresh without minute data. Keep the previous figures, which carry
 * their own time, for up to 30 minutes after that time. */
export function keepMinutes(previous:CopilotReading|null,next:CopilotReading):CopilotReading{
 if(next.minuteBars.length||!previous?.minuteBars.length||previous.symbol!==next.symbol||!previous.minuteAsOf||Date.parse(next.asOf)-Date.parse(previous.minuteAsOf)>30*60_000)return next;
 const {minuteBars,minuteAtr,hourRange,hourRangeSession,minuteSource,minuteAsOf,premarket}=previous;
 return {...next,minuteBars,minuteAtr,hourRange,hourRangeSession,minuteSource,minuteAsOf,premarket};
}
/** Latest real-time trade from IEX, one exchange. Null for delayed feeds or an old trade. */
export function liveTrade(evidence:AlpacaMarketEvidence|undefined){
 const t=evidence?.feed==="IEX"?evidence.latestTrade:null;
 return t?.status==="current"?{price:t.price,asOf:t.asOf}:null;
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

