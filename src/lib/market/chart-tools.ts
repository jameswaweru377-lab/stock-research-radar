import type {ChartBar} from "./chart-intervals";

export type Value=number|null;
/** Match the final underlying bar; do not fill from a nearby candle. */
export function chartStudyIndices(
 input:readonly Pick<ChartBar,"timestamp">[],
 display:readonly Pick<ChartBar,"timestamp"|"through">[],
):number[]{
 const byTime=new Map<number,number>();
 input.forEach((bar,i)=>{
  const time=Date.parse(bar.timestamp);
  if(Number.isFinite(time))byTime.set(time,byTime.has(time)?-1:i);
 });
 return display.map(bar=>byTime.get(Date.parse(bar.through??bar.timestamp))??-1);
}
export const sma=(values:number[],length:number):Value[]=>{
 let sum=0;return values.map((n,i)=>{sum+=n;if(i>=length)sum-=values[i-length];return i>=length-1?sum/length:null;});
};
export function ema(values:number[],length:number):Value[]{
 const alpha=2/(length+1);let previous=0,sum=0;
 return values.map((n,i)=>{if(i<length){sum+=n;if(i<length-1)return null;previous=sum/length;}else previous=alpha*n+(1-alpha)*previous;return previous;});
}
export function rsi(values:number[],length=14):Value[]{
 let gain=0,loss=0;
 return values.map((n,i)=>{if(i===0)return null;const delta=n-values[i-1],g=Math.max(0,delta),l=Math.max(0,-delta);
  if(i<=length){gain+=g;loss+=l;if(i<length)return null;gain/=length;loss/=length;}else{gain=(gain*(length-1)+g)/length;loss=(loss*(length-1)+l)/length;}
  return loss===0?gain===0?50:100:100-100/(1+gain/loss);});
}
export function bollinger(values:number[],length=20){
 const middle=sma(values,length);
 const deviation=middle.map((mean,i)=>mean===null?null:Math.sqrt(values.slice(i-length+1,i+1).reduce((sum,v)=>sum+(v-mean)**2,0)/length));
 return {middle,upper:middle.map((m,i)=>m===null?null:m+2*deviation[i]!),lower:middle.map((m,i)=>m===null?null:m-2*deviation[i]!)};
}
export function macd(values:number[]){
 const fast=ema(values,12),slow=ema(values,26);
 const line=values.map((_,i)=>fast[i]===null||slow[i]===null?null:fast[i]!-slow[i]!);
 const signalValues=ema(line.filter((v):v is number=>v!==null),9);
 const signal=line.map((v,i)=>v===null?null:signalValues[i-25]??null);
 const histogram=line.map((v,i)=>v===null||signal[i]===null?null:v-signal[i]!);
 return {line,signal,histogram};
}
export function heikinAshi(bars:ChartBar[]):ChartBar[]{
 let prev:ChartBar|undefined;
 return bars.map(bar=>{const close=(bar.open+bar.high+bar.low+bar.close)/4,open=prev?(prev.open+prev.close)/2:(bar.open+bar.close)/2;
  const result={...bar,open,close,high:Math.max(bar.high,open,close),low:Math.min(bar.low,open,close)};prev=result;return result;});
}
export const chartRanges=["1H","1D","5D","1M","3M","6M","YTD","1Y","2Y","5Y","All"] as const;
export type ChartRange=typeof chartRanges[number];
export function rangeCutoff(latest:string,range:ChartRange):number{
 const end=new Date(latest);if(range==="All")return -Infinity;
 if(range==="YTD")return Date.UTC(end.getUTCFullYear(),0,1)-1;
 if(range==="1H"||range==="1D"||range==="5D")return end.getTime()-({"1H":3600000,"1D":86400000,"5D":432000000}[range]);
 const months=range==="1M"?1:range==="3M"?3:range==="6M"?6:range==="1Y"?12:range==="5Y"?60:24;
 const day=end.getUTCDate();end.setUTCDate(1);end.setUTCMonth(end.getUTCMonth()-months);
 const last=new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()+1,0)).getUTCDate();end.setUTCDate(Math.min(day,last));return end.getTime();
}
export function rangeCount(bars:ChartBar[],range:ChartRange):number{
 const latest=bars.at(-1);if(!latest)return 0;const cutoff=rangeCutoff(latest.timestamp,range);return bars.filter(bar=>Date.parse(bar.timestamp)>cutoff).length;
}

export const drawingKinds=["trend","horizontal","vertical","rectangle","measure","fib","text"] as const;
export type DrawingKind=typeof drawingKinds[number];
export type ChartPoint={timestamp:string;price:number};
export type Drawing={kind:DrawingKind;a:ChartPoint;b:ChartPoint;text?:string};
function point(v:unknown):v is ChartPoint{
 if(!v||typeof v!=="object")return false;const p=v as Partial<ChartPoint>;
 return typeof p.timestamp==="string"&&p.timestamp.length<=40&&Number.isFinite(Date.parse(p.timestamp))&&typeof p.price==="number"&&Number.isFinite(p.price)&&p.price>=0;
}
export function parseDrawings(value:unknown):Drawing[]{
 if(!Array.isArray(value))return [];
 return value.slice(-100).flatMap(d=>d&&typeof d==="object"&&drawingKinds.includes(d.kind)&&point(d.a)&&point(d.b)&&(d.kind!=="text"||typeof d.text==="string"&&d.text.trim().length>0&&d.text.length<=120)?[{kind:d.kind,a:{timestamp:d.a.timestamp,price:d.a.price},b:{timestamp:d.b.timestamp,price:d.b.price},...(d.kind==="text"?{text:d.text}: {})}]:[]);
}
/** Fibonacci retracement: 0% sits at the second click (the end of the move), 100% at the first, as on TradingView. */
export const fibLevelPrice=(start:number,end:number,level:number)=>end+(start-end)*level;
export function drawingChange(a:number,b:number){return {difference:b-a,percent:a===0?null:(b-a)/a*100};}
export function chartCsv(bars:ChartBar[]){
 const quoteBased=bars.some(bar=>typeof bar.quoteUpdates==="number");
 const header=quoteBased?"timestamp,open,high,low,close,trade_volume,quote_updates,price_basis":"timestamp,open,high,low,close,volume";
 return [header,...bars.map(bar=>[bar.timestamp,bar.open,bar.high,bar.low,bar.close,bar.volume,...(quoteBased?[bar.quoteUpdates??0,"bid_ask_midpoint"]:[])].join(","))].join("\n");
}
