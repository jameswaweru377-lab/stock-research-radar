import type { ChartBar } from "./chart-intervals";

/** SIP can only take ownership of a bar when its entire interval is delayed.
 * Never combine partial OHLC/volume from two venues into a single candle. */
export function stockBarMilliseconds(interval:string):number|null {
 const n=Number(interval.slice(0,-1));
 return interval.endsWith("m")?n*60_000:interval.endsWith("h")?n*3_600_000:null;
}
export function delayedBarBoundary(now:number,interval:string){
 const step=stockBarMilliseconds(interval)??60_000;
 return Math.floor((now-900_000)/step)*step;
}
export function verifiedStockBars(bars:readonly ChartBar[]){
 // A real one-trade flat candle is valid; a zero-volume carry-forward is not.
 return bars.filter(b=>Number.isFinite(b.volume)&&b.volume>0);
}
export function reconcileStockBars(sip:readonly ChartBar[],iex:readonly ChartBar[],boundary:number,now:number,allowLive:boolean){
 const byTime=new Map<number,ChartBar>();
 for(const bar of verifiedStockBars(sip)){
  const stamp=Date.parse(bar.timestamp);
  if(stamp<boundary)byTime.set(stamp,bar);
 }
 if(allowLive)for(const bar of verifiedStockBars(iex)){
  const stamp=Date.parse(bar.timestamp);
  if(stamp>=boundary&&stamp<=now)byTime.set(stamp,bar);
 }
 return [...byTime.values()].sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
}
