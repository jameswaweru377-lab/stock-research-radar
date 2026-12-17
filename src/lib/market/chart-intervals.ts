
export const chartGroups = [
 {label:"Ticks",items:["1T","10T","100T","1000T"]},
 {label:"Seconds",items:["1s","2s","5s","10s","15s","30s","45s"]},
 {label:"Minutes",items:["1m","2m","3m","5m","10m","15m","30m","45m"]},
 {label:"Hours",items:["1h","2h","3h","4h"]},
 {label:"Days",items:["1d","2d","1w","1mo"]},
 {label:"Price ranges (USD cents)",items:["1R","10R","100R","1000R"]},
] as const;
export function chartIntervalLabel(interval: string) {
 const match = /^(\d+)(mo|[smhdwTR])$/.exec(interval);
 if (!match) return interval;
 const [, count, unit] = match;
 const labels: Record<string,string> = { s:"second", m:"minute", h:"hour", d:"day", w:"week", mo:"month", T:"tick", R:"cent range" };
 return count + " " + labels[unit] + (count === "1" ? "" : "s");
}
export const validInterval=(v:string)=>chartGroups.some(g=>(g.items as readonly string[]).includes(v));
export type ChartBar={timestamp:string;open:number;high:number;low:number;close:number;volume:number;quoteUpdates?:number;vwap?:number;/** Last bar inside a joined candle. */through?:string};
export type ChartTrade={t:string;p:number;s:number};
export type ChartQuote={t:string;bp:number;ap:number};
export const positive=(n:unknown):n is number=>typeof n==="number"&&Number.isFinite(n)&&n>0;
export function aggregateTrades(trades:ChartTrade[],interval:string):ChartBar[]{
 const n=Number(interval.slice(0,-1)),ticks=interval.endsWith("T");
 if(!validInterval(interval)||(!ticks&&!interval.endsWith("s")))return [];
 const sorted=trades.filter(t=>Number.isFinite(Date.parse(t.t))&&positive(t.p)&&positive(t.s)).sort((a,b)=>a.t.localeCompare(b.t));
 const out:ChartBar[]=[];
 let bucket=-1,count=0;
 for(const t of sorted){
   const k=ticks?Math.floor(count/n):Math.floor(Date.parse(t.t)/(n*1000));
   if(k!==bucket){out.push({timestamp:ticks?t.t:new Date(k*n*1000).toISOString(),open:t.p,high:t.p,low:t.p,close:t.p,volume:t.s});bucket=k;}
   else{const bar=out[out.length-1];bar.high=Math.max(bar.high,t.p);bar.low=Math.min(bar.low,t.p);bar.close=t.p;bar.volume+=t.s;}
   count++;
 }
 return out;
}
export function parseBars(raw:unknown):ChartBar[]{
 if(!Array.isArray(raw))return [];
 return raw.flatMap(item=>{
  if(!item||typeof item!=="object")return [];
  const {t,o,h,l,c,v,vw}=item;
  if(typeof t!=="string"||!Number.isFinite(Date.parse(t))||![o,h,l,c].every(positive)||typeof v!=="number"||!Number.isFinite(v)||v<0||l>Math.min(o,c)||h<Math.max(o,c)||h<l)return [];
  return [{timestamp:t,open:o,high:h,low:l,close:c,volume:v,...(positive(vw)?{vwap:vw}:{})}];
 }).sort((a,b)=>a.timestamp.localeCompare(b.timestamp));
}
export function twoDayBars(bars:ChartBar[]):ChartBar[]{
 const out:ChartBar[]=[];
 for(let i=0;i<bars.length;i+=2){const a=bars[i],b=bars[i+1];if(!b)break;out.push({timestamp:a.timestamp,open:a.open,high:Math.max(a.high,b.high),low:Math.min(a.low,b.low),close:b.close,volume:a.volume+b.volume});}return out;
}

/** Observed-price range bars. R is a fixed USD cent, not an exchange tick-size claim.
 * Gaps are kept as actual observed prices; no synthetic executions or intermediate bars. */
export function rangeTradeBars(trades:ChartTrade[],interval:string):ChartBar[]{
 if(!validInterval(interval)||!interval.endsWith("R"))return [];
 const target=Number(interval.slice(0,-1))/100;
 const sorted=trades.filter(t=>Number.isFinite(Date.parse(t.t))&&positive(t.p)&&positive(t.s)).sort((a,b)=>a.t.localeCompare(b.t));
 const out:ChartBar[]=[];let current:ChartBar|null=null;
 for(const t of sorted){
  if(!current)current={timestamp:t.t,open:t.p,high:t.p,low:t.p,close:t.p,volume:t.s};
  else{current.high=Math.max(current.high,t.p);current.low=Math.min(current.low,t.p);current.close=t.p;current.volume+=t.s;}
  if(current.high-current.low+1e-9>=target){out.push(current);current=null;}
 }
 if(current)out.push(current);
 return out;
}
