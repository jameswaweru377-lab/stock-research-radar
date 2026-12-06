import type {ChartBar} from "./chart-intervals";
import {marketSessionState} from "../studio/market-session";

export type ExtendedPhase="pre-market"|"after-hours";
export type ExtendedObservation={phase:ExtendedPhase;timestamp:string;price:number;session:string};
const ny=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
// Trading-day offsets do not change during pre/regular/after-hours. Cache
// the exchange clock and calendar per day, rather than invoking Intl for
// each of hundreds of candles on a Worker or on every chart render.
const dayMs=86400000,minuteMs=60000;
const offsets=new Map<number,number>(),profiles=new Map<number,{date:string;open:boolean;close:number}>();
function remember<K,V>(map:Map<K,V>,key:K,value:V){if(map.size>=256)map.delete(map.keys().next().value!);map.set(key,value);return value;}
function localClock(timestamp:string){
 const time=Date.parse(timestamp);if(!Number.isFinite(time))return null;
 const utcDay=Math.floor(time/dayMs)*dayMs;
 let offset=offsets.get(utcDay);
 if(offset===undefined){
  const noon=utcDay+12*3600000,p=Object.fromEntries(ny.formatToParts(new Date(noon)).map(v=>[v.type,v.value]));
  offset=remember(offsets,utcDay,Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day),Number(p.hour),Number(p.minute))-noon);
 }
 const local=time+offset,day=Math.floor(local/dayMs)*dayMs;
 return {time,day,offset,minute:Math.floor((local-day)/minuteMs)};
}
function profile(day:number,offset:number){
 const known=profiles.get(day);if(known)return known;
 const local=new Date(day),year=local.getUTCFullYear(),date=local.toISOString().slice(0,10);
 const inCalendar=year>=2026&&year<=2028;
 const regular=inCalendar?marketSessionState(new Date(day-offset+12*3600000))==="regular":![0,6].includes(local.getUTCDay());
 const close=inCalendar&&regular&&marketSessionState(new Date(day-offset+13*3600000))==="after-hours"?780:960;
 return remember(profiles,day,{date,open:regular,close});
}
export function stockSessionDuration(timestamp:string){const clock=localClock(timestamp);return clock?profile(clock.day,clock.offset).close-570:0;}
export function stockSessionMinute(timestamp:string){return (localClock(timestamp)?.minute??-1)-570;}
export function stockBarDate(timestamp:string){
 const clock=localClock(timestamp);return clock?profile(clock.day,clock.offset).date:null;
}
/** Use the published calendar for current dates; older provider observations
 * retain their exchange-local normal session times. */
export function stockBarSession(timestamp:string):ReturnType<typeof marketSessionState>{
 const clock=localClock(timestamp);if(!clock)return "closed";
 const {day,offset,minute,time}=clock,p=profile(day,offset);
 if(p.open){
  if(minute>=240&&minute<570)return "pre-market";
  if(minute>=570&&minute<p.close)return "regular";
  if(minute>=p.close&&minute<1200)return "after-hours";
 }
 // Overnight classification is only needed outside the ordinary session.
 return minute<240||minute>=1200?marketSessionState(new Date(time)):"closed";
}
export const isIntradayChart=(interval:string)=>/^(?:\d+[mhTsR]|\d+ tick)$/.test(interval);
export const isExtendedPhase=(phase:string):phase is ExtendedPhase=>phase==="pre-market"||phase==="after-hours";
export const extendedLabel=(phase:ExtendedPhase)=>phase==="pre-market"?"Pre-market":"After hours";
export const extendedBar=(bar:ChartBar,interval:string,stock:boolean)=>stock&&isIntradayChart(interval)&&isExtendedPhase(stockBarSession(bar.timestamp));

/** Group contiguous actual observations, not fabricated clock buckets. */
export function sessionBands(bars:readonly ChartBar[],isExtended:(b:ChartBar)=>boolean){
 const out:{start:number;end:number}[]=[];
 for(let i=0;i<bars.length;i++){
  if(!isExtended(bars[i]))continue;
  const prev=out.at(-1);
  if(prev&&prev.end===i)prev.end=i+1;else out.push({start:i,end:i+1});
 }
 return out;
}

/** Split a line at transition edges; the shared boundary edge is grey when
 * either endpoint is extended, never a regular-session price change. */
export function sessionLineRuns(bars:readonly ChartBar[],isExtended:(b:ChartBar)=>boolean){
 if(!bars.length)return [];
 const flags=bars.map(isExtended);
 const runs:{start:number;end:number;extended:boolean}[]=[];
 if(bars.length===1)return [{start:0,end:1,extended:flags[0]}];
 for(let i=1;i<bars.length;i++){
  const extended=flags[i-1]||flags[i],prev=runs.at(-1);
  if(prev&&prev.extended===extended)prev.end=i+1;else runs.push({start:i-1,end:i+1,extended});
 }
 return runs;
}
