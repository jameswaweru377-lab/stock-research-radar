import type {ChartBar} from "./chart-intervals";
import {atr,bollinger,rsi,type Value} from "./chart-tools";

export const TECHNICAL_CALCULATION_VERSION="technical-v1";
const validPeriod=(n:number)=>Number.isInteger(n)&&n>0;
const typical=(b:ChartBar)=>(b.high+b.low+b.close)/3;

/** Candle-based approximation, not consolidated trade VWAP. */
export function anchoredVwap(bars:ChartBar[],anchor:number):Value[]{
 let total=0,weighted=0;
 return bars.map((b,i)=>{
  if(!Number.isInteger(anchor)||anchor<0||i<anchor)return null;
  total+=b.volume;weighted+=typical(b)*b.volume;
  return total>0?weighted/total:null;
 });
}

export type VwapAnchorMode="loaded"|"session"|"swing-low"|"swing-high"|"breakout"|"manual";
/** Resolve an anchor from loaded observations only. The last candle may be forming. */
export function resolveVwapAnchor(bars:ChartBar[],mode:VwapAnchorMode,manual:string|null=null,sessionStart:number|null=null):number{
 if(mode==="loaded")return bars.length?0:-1;
 if(mode==="manual")return bars.findIndex(b=>b.timestamp===manual);
 if(mode==="session")return sessionStart===null?-1:bars.findIndex(b=>Date.parse(b.timestamp)===sessionStart);
 const closed=bars.slice(0,-1);
 if(mode==="breakout"){
  for(let i=closed.length-1;i>=20;i--){
   const history=closed.slice(i-20,i),b=closed[i];
   if(b.close>Math.max(...history.map(x=>x.high))||b.close<Math.min(...history.map(x=>x.low)))return i;
  }
  return -1;
 }
 if(mode!=="swing-low"&&mode!=="swing-high")return -1;
 const side=mode==="swing-low"?"low":"high";
 for(let i=closed.length-3;i>=2;i--){
  if(closed.slice(i-2,i+3).every((b,j)=>j===2||(side==="low"?b.low>closed[i].low:b.high<closed[i].high)))return i;
 }
 return -1;
}

/** Wilder smoothing with null warmup, preserving source indices. */
function wilder(values:Value[],period:number):Value[]{
 let count=0,sum=0,previous=0;
 return values.map(v=>{
  if(v===null||!validPeriod(period))return null;
  if(count<period){sum+=v;count++;if(count<period)return null;previous=sum/period;}
  else previous=(previous*(period-1)+v)/period;
  return previous;
 });
}
export function directionalMovement(bars:ChartBar[],period=14){
 const ranges=atr(bars,period);
 const positive=wilder(bars.map((b,i)=>{if(!i)return null;const up=b.high-bars[i-1].high,down=bars[i-1].low-b.low;return up>0&&up>down?up:0;}),period);
 const negative=wilder(bars.map((b,i)=>{if(!i)return null;const up=b.high-bars[i-1].high,down=bars[i-1].low-b.low;return down>0&&down>up?down:0;}),period);
 const di=(values:Value[])=>values.map((v,i)=>v===null||ranges[i]===null?null:ranges[i]!>0?v/ranges[i]!*100:0);
 const plusDI=di(positive),minusDI=di(negative);
 const dx=plusDI.map((p,i)=>{const m=minusDI[i];return p===null||m===null?null:p+m>0?100*Math.abs(p-m)/(p+m):0;});
 return {plusDI,minusDI,adx:wilder(dx,period)};
}

export type VolumeProfile={method:"candle-typical-price";poc:number;vah:number;val:number;totalVolume:number;valueAreaVolume:number;bins:{price:number;volume:number}[]};
/** Allocate each candle's reported volume to its typical-price bin. */
export function volumeProfile(bars:ChartBar[],binCount=24,valueArea=.7):VolumeProfile|null{
 if(!bars.length||!validPeriod(binCount)||binCount>200||!(valueArea>0&&valueArea<=1))return null;
 const prices=bars.map(typical),low=Math.min(...prices),high=Math.max(...prices),step=(high-low)/binCount;
 const bins=Array.from({length:step>0?binCount:1},(_,i)=>({price:step>0?low+(i+.5)*step:low,volume:0}));
 bars.forEach((b,i)=>{const index=step>0?Math.min(binCount-1,Math.floor((prices[i]-low)/step)):0;bins[index].volume+=b.volume;});
 const totalVolume=bins.reduce((sum,b)=>sum+b.volume,0);if(!(totalVolume>0))return null;
 const pocIndex=bins.reduce((best,b,i)=>b.volume>bins[best].volume?i:best,0);
 let left=pocIndex,right=pocIndex,valueAreaVolume=bins[pocIndex].volume;
 while(valueAreaVolume<totalVolume*valueArea&&(left>0||right<bins.length-1)){
  const below=left>0?bins[left-1].volume:-1,above=right<bins.length-1?bins[right+1].volume:-1;
  if(below>=above)valueAreaVolume+=bins[--left].volume;else valueAreaVolume+=bins[++right].volume;
 }
 return {method:"candle-typical-price",poc:bins[pocIndex].price,val:step>0?low+left*step:low,vah:step>0?low+(right+1)*step:high,totalVolume,valueAreaVolume,bins};
}

export function supertrend(bars:ChartBar[],period=10,multiplier=3){
 const ranges=atr(bars,period),direction:("bullish"|"bearish"|null)[]=[],line:Value[]=[];
 let upper=0,lower=0,trend:"bullish"|"bearish"|null=null;
 bars.forEach((b,i)=>{
  const range=ranges[i];if(range===null||!(multiplier>0)){line.push(null);direction.push(null);return;}
  const mid=(b.high+b.low)/2,bu=mid+multiplier*range,bl=mid-multiplier*range,previous=bars[i-1]?.close;
  if(trend===null){upper=bu;lower=bl;trend="bearish";}
  else{
   upper=bu<upper||previous>upper?bu:upper;
   lower=bl>lower||previous<lower?bl:lower;
   if(trend==="bearish"&&b.close>upper)trend="bullish";else if(trend==="bullish"&&b.close<lower)trend="bearish";
  }
  line.push(trend==="bullish"?lower:upper);direction.push(trend);
 });
 return {line,direction};
}

export function onBalanceVolume(bars:ChartBar[]):number[]{
 let total=0;
 return bars.map((b,i)=>{if(i)total+=Math.sign(b.close-bars[i-1].close)*b.volume;return total;});
}
export type Divergence={kind:"regular-bullish"|"regular-bearish"|"hidden-bullish"|"hidden-bearish";pivotIndex:number;previousPivotIndex:number;detectedIndex:number};
export function rsiDivergence(bars:ChartBar[],values:Value[]=rsi(bars.map(b=>b.close)),radius=2):Divergence[]{
 const events:Divergence[]=[];if(!validPeriod(radius))return events;
 let priorLow:number|null=null,priorHigh:number|null=null;
 for(let i=radius;i+radius<bars.length;i++){
  const current=values[i];if(current==null)continue;
  const neighbors=bars.slice(i-radius,i+radius+1).filter((_,j)=>j!==radius);
  for(const side of ["low","high"] as const){
   const low=side==="low",price=bars[i][side];
   if(!neighbors.every(b=>low?b[side]>price:b[side]<price))continue;
   const previous=low?priorLow:priorHigh;
   if(previous!==null&&values[previous]!=null){
    const oldPrice=bars[previous][side],oldRsi=values[previous]!;
    const regular=low?price<oldPrice&&current>oldRsi:price>oldPrice&&current<oldRsi;
    const hidden=low?price>oldPrice&&current<oldRsi:price<oldPrice&&current>oldRsi;
    if(regular||hidden)events.push({kind:regular?(low?"regular-bullish":"regular-bearish"):(low?"hidden-bullish":"hidden-bearish"),pivotIndex:i,previousPivotIndex:previous,detectedIndex:i+radius});
   }
   if(low)priorLow=i;else priorHigh=i;
  }
 }
 return events;
}
export type Squeeze={bandwidth:number;compressed:boolean;released:boolean;direction:"bullish"|"bearish"|null};
export function bollingerSqueeze(bars:ChartBar[],period=20,baseline=100):(Squeeze|null)[]{
 if(!validPeriod(period)||!validPeriod(baseline))return bars.map(()=>null);
 const bb=bollinger(bars.map(b=>b.close),period);
 const widths=bb.middle.map((m,i)=>m===null||m<=0?null:(bb.upper[i]!-bb.lower[i]!)/m);
 const result:(Squeeze|null)[]=[];
 widths.forEach((width,i)=>{
  const history=widths.slice(Math.max(0,i-baseline),i);
  if(width===null||history.length<baseline||history.some(v=>v===null)){result.push(null);return;}
  const sorted=(history as number[]).sort((a,b)=>a-b),threshold=sorted[Math.floor((baseline-1)*.2)];
  const compressed=width<=threshold,released=result[i-1]?.compressed===true&&!compressed;
  const direction=released?(bars[i].close>bb.middle[i]!?"bullish":bars[i].close<bb.middle[i]!?"bearish":null):null;
  result.push({bandwidth:width,compressed,released,direction});
 });
 return result;
}
