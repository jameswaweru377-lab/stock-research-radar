import type {ChartBar} from "./chart-intervals";
/** Folds the latest real trade price into the chart's newest candle (or opens a new one), so the live candle moves
 * between provider refreshes. Only same-day minute charts, and only a price seen in the last few minutes. */
export function withLiveTick(bars:readonly ChartBar[],price:number|null|undefined,at:string|null|undefined,stepMinutes:number,nowMs=Date.now()):ChartBar[]{
 const last=bars.at(-1),atMs=Date.parse(at??"");
 if(!last||price==null||!Number.isFinite(price)||price<=0||!Number.isFinite(atMs)||stepMinutes<=0)return [...bars];
 if(nowMs-atMs>5*60_000||atMs-nowMs>60_000)return [...bars];
 const step=stepMinutes*60_000,bucket=Math.floor(atMs/step)*step,lastMs=Date.parse(last.timestamp);
 if(!Number.isFinite(lastMs)||bucket<lastMs)return [...bars];
 if(bucket===lastMs)return [...bars.slice(0,-1),{...last,high:Math.max(last.high,price),low:Math.min(last.low,price),close:price}];
 if(bucket-lastMs>2*step)return [...bars];
 return [...bars,{timestamp:new Date(bucket).toISOString(),open:last.close,high:Math.max(last.close,price),low:Math.min(last.close,price),close:price,volume:0}];
}
