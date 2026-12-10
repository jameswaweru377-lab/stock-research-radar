import type {ChartBar} from "./chart-intervals";

/**
 * Market-structure drawings (BoS, CHoCH, liquidity sweeps) for CLOSED candles only.
 *
 * - A swing high/low needs `swing` candles on each side, so it is only known `swing` candles later.
 *   Events use a swing only after it is known: drawings never repaint.
 * - BoS: price breaks the latest swing in the direction of the current structure (or the first break).
 * - CHoCH (change of character): the first break against the current structure.
 * - Sweep: the wick goes through the swing but the candle closes back inside. One sweep per swing.
 *
 * These are descriptions of what price did. On our own 2022–2023 tests they did not predict
 * the next move better than random times, and the chart says so.
 */
export type Swing={kind:"high"|"low";index:number;timestamp:string;price:number;known:number};
export type StructureDrawing={kind:"BOS"|"CHoCH"|"Sweep";direction:"bullish"|"bearish";price:number;from:{index:number;timestamp:string};to:{index:number;timestamp:string}};
export type StructureOptions={swing?:number;breakBy?:"close"|"wick"};

const ok=(b:ChartBar)=>[b.open,b.high,b.low,b.close].every(Number.isFinite)&&b.high>=b.low&&b.low>0;

export function findSwings(bars:readonly ChartBar[],swing=3):Swing[]{
 const out:Swing[]=[];
 for(let i=swing;i+swing<bars.length;i++){
  const b=bars[i];if(!ok(b))continue;
  let high=true,low=true;
  for(let j=i-swing;j<=i+swing;j++){
   if(j===i)continue;const o=bars[j];if(!ok(o)){high=low=false;break;}
   // Strict on the left, not-higher on the right: a flat double top marks the first peak only.
   if(j<i?o.high>=b.high:o.high>b.high)high=false;
   if(j<i?o.low<=b.low:o.low<b.low)low=false;
  }
  if(high)out.push({kind:"high",index:i,timestamp:b.timestamp,price:b.high,known:i+swing});
  if(low)out.push({kind:"low",index:i,timestamp:b.timestamp,price:b.low,known:i+swing});
 }
 return out;
}

export function marketStructure(bars:readonly ChartBar[],{swing=3,breakBy="close"}:StructureOptions={}):{swings:Swing[];drawings:StructureDrawing[]}{
 const swings=findSwings(bars,swing),drawings:StructureDrawing[]=[];
 let next=0,trend:"up"|"down"|null=null;
 let high:Swing|null=null,low:Swing|null=null,highSwept=false,lowSwept=false;
 for(let t=0;t<bars.length;t++){
  // Swings become usable only once enough later candles have closed.
  while(next<swings.length&&swings[next].known<=t){
   const s=swings[next++];
   if(s.kind==="high"){high=s;highSwept=false;}else{low=s;lowSwept=false;}
  }
  const b=bars[t];if(!ok(b))continue;
  const up=breakBy==="close"?b.close:b.high,down=breakBy==="close"?b.close:b.low;
  if(high&&t>high.index){
   if(up>high.price){
    drawings.push({kind:trend==="down"?"CHoCH":"BOS",direction:"bullish",price:high.price,from:{index:high.index,timestamp:high.timestamp},to:{index:t,timestamp:b.timestamp}});
    trend="up";high=null;
   }else if(!highSwept&&b.high>high.price){
    drawings.push({kind:"Sweep",direction:"bearish",price:high.price,from:{index:high.index,timestamp:high.timestamp},to:{index:t,timestamp:b.timestamp}});
    highSwept=true;
   }
  }
  if(low&&t>low.index){
   if(down<low.price){
    drawings.push({kind:trend==="up"?"CHoCH":"BOS",direction:"bearish",price:low.price,from:{index:low.index,timestamp:low.timestamp},to:{index:t,timestamp:b.timestamp}});
    trend="down";low=null;
   }else if(!lowSwept&&b.low<low.price){
    drawings.push({kind:"Sweep",direction:"bullish",price:low.price,from:{index:low.index,timestamp:low.timestamp},to:{index:t,timestamp:b.timestamp}});
    lowSwept=true;
   }
  }
 }
 return {swings,drawings};
}

/**
 * Liquidity hunt (sweep and reclaim), matching "Liquidity Hunter | Clean Signals" by ReubenMiles
 * (Pine v6, MPL 2.0, https://www.tradingview.com/script/W7ShWSPB-Liquidity-Hunter-Clean-Signals/):
 * the latest confirmed pivot low (pivothigh/pivotlow, `swing` candles each side, default 5);
 * a CLOSED candle whose low goes below it and whose close is back above it (mirror for highs).
 *
 * Differences from the original, on purpose:
 * - one mark per swing: the original prints again on every later candle that wicks through the same old level;
 * - `maxWait` (default 0 = same candle, as the original) can allow the close back to come a few candles later;
 * - the forming candle is never used, and the marks are descriptions, not BUY/SELL labels.
 */
export type LiquidityHunt={direction:"up"|"down";level:number;extreme:number;swing:{index:number;timestamp:string};sweep:{index:number;timestamp:string};reclaim:{index:number;timestamp:string}};
export function liquidityHunts(bars:readonly ChartBar[],{swing=5,maxWait=0}:{swing?:number;maxWait?:number}={}):LiquidityHunt[]{
 const swings=findSwings(bars,swing),out:LiquidityHunt[]=[];
 type Watch={s:Swing;sweptAt:number|null;extreme:number;done:boolean};
 let next=0,low:Watch|null=null,high:Watch|null=null;
 for(let t=0;t<bars.length;t++){
  while(next<swings.length&&swings[next].known<=t){
   const s=swings[next++],w={s,sweptAt:null,extreme:s.price,done:false};
   if(s.kind==="low")low=w;else high=w;
  }
  const b=bars[t];if(!ok(b))continue;
  for(const w of [low,high]){
   if(!w||w.done||t<=w.s.index)continue;
   const isLow=w.s.kind==="low",through=isLow?b.low<w.s.price:b.high>w.s.price;
   if(w.sweptAt===null){if(!through)continue;w.sweptAt=t;}
   w.extreme=isLow?Math.min(w.extreme,b.low):Math.max(w.extreme,b.high);
   const back=isLow?b.close>w.s.price:b.close<w.s.price;
   if(back){
    out.push({direction:isLow?"up":"down",level:w.s.price,extreme:w.extreme,swing:{index:w.s.index,timestamp:w.s.timestamp},sweep:{index:w.sweptAt,timestamp:bars[w.sweptAt].timestamp},reclaim:{index:t,timestamp:b.timestamp}});
    w.done=true;
   }else if(t-w.sweptAt>=maxWait)w.done=true;
  }
 }
 return out;
}
