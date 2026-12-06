import {validInterval,type ChartBar} from "./chart-intervals";
import {validCryptoInterval,validCryptoPair,cryptoTimeframe} from "./crypto-market";

export const chartHistoryPageSize=500;
export const chartHistoryMemoryLimit=12_000;
export const chartHistoryFloor=Date.parse("2016-01-01T00:00:00Z");
export const validHistoryInterval=(symbol:string,interval:string)=>validCryptoPair(symbol)
 ? validCryptoInterval(interval)&&!/[Ts]$/.test(interval)
 : validInterval(interval)&&!/[TsR]$/.test(interval)&&interval!=="2d";
export const stockTimeframe=(interval:string)=>interval==="1w"?"1Week":interval==="1mo"?"1Month":interval.endsWith("m")?interval.slice(0,-1)+"Min":interval.endsWith("h")?interval.slice(0,-1)+"Hour":"1Day";
export function historyPageBounds(symbol:string,interval:string,before:string,now=Date.now()){
 const cursor=Date.parse(before),crypto=validCryptoPair(symbol);
 if(!validHistoryInterval(symbol,interval)||!Number.isFinite(cursor)||cursor>now||cursor<=chartHistoryFloor)return null;
 const step=interval==="1mo"?31*86400000:interval==="1w"?7*86400000:interval==="1d"?86400000:interval.endsWith("h")?Number(interval.slice(0,-1))*3600000:Number(interval.slice(0,-1))*60000;
 // Cursor is exclusive. Stock bars can only be retrieved when fully delayed.
 const end=Math.min(cursor-1,crypto?now-1:Math.floor((now-900000)/Math.min(step,86400000))*Math.min(step,86400000)-1);
 if(end<chartHistoryFloor)return null;
 const window=Math.max(7*86400000,step*chartHistoryPageSize*(crypto?2:5));
 const start=Math.max(chartHistoryFloor,Math.floor((end-window)/86400000)*86400000);
 return {start:new Date(start).toISOString(),end:new Date(end).toISOString(),timeframe:crypto?cryptoTimeframe(interval as Parameters<typeof cryptoTimeframe>[0]):stockTimeframe(interval)};
}
export type ChartHistoryPage={status:"ok";bars:ChartBar[];nextBefore:string|null;source:string};
export function mergeHistoryBars(older:readonly ChartBar[],current:readonly ChartBar[]){
 const byTime=new Map<number,ChartBar>();
 for(const b of [...older,...current]){const t=Date.parse(b.timestamp);if(Number.isFinite(t))byTime.set(t,b);}
 return [...byTime].sort((a,b)=>a[0]-b[0]).map(([,b])=>b);
}
export function nextHistoryCursor(bars:readonly ChartBar[],start:string,bounded:boolean){
 const earliest=bars[0]?.timestamp;
 const next=bounded&&earliest?earliest:start;
 return Date.parse(next)>chartHistoryFloor?next:null;
}
