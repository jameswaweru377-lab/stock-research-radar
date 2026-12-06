import type { ChartBar } from "./chart-intervals";

/** Work in CSS pixels, not a scaled desktop canvas. */
export function chartGeometry(width:number,height:number,volume:boolean,indicatorPanels=0,fastInterval=false,overlayVolume=false) {
  const left=10, right=Math.max(left+1,width-(overlayVolume?(width<480?72:82):(width<480?86:104))), top=16;
  const finalBottom=height-(overlayVolume?26:34);
  // Second/tick charts need the price pane to dominate. Keep volume and
  // oscillator panes available, but do not let them compress the candles.
  const indicatorHeight=fastInterval
    ? Math.max(42,Math.min(68,Math.round(height*.09)))
    : Math.max(46,Math.min(90,Math.round(height*.12)));
  const volumeBottom=finalBottom-indicatorHeight*indicatorPanels;
  const volumeHeight=fastInterval
    ? Math.max(38,Math.min(68,Math.round(height*.10)))
    : Math.max(48,Math.min(132,Math.round(height*.20)));
  const priceBottom=volume&&!overlayVolume?volumeBottom-volumeHeight:volumeBottom;
  const candleSpacing = fastInterval ? 8 : 8.5;
  return {width,height,left,right,top,priceBottom,volumeBottom,finalBottom,indicatorHeight,capacity:Math.max(8,Math.floor((right-left)/candleSpacing))};
 }

/** Show a tighter, readable sample on second/tick charts by default.
 * Users can still zoom out to the full loaded history. */
export function defaultChartSlots(capacity:number,fastInterval=false){
 const available=Math.max(8,Math.floor(capacity));
 return fastInterval?Math.min(available,50):available;
}

export const chartPrice=(value:number)=>value.toLocaleString("en-US",{
  minimumFractionDigits:2,
  maximumFractionDigits: value<.01?10:value<1?6:value<10?4:2,
});

/** Change precision follows the instrument price, not the size of its delta. */
export const chartChange=(delta:number,price:number)=>{const digits=Math.abs(price)>=1?2:4;return Math.abs(delta).toLocaleString("en-US",{minimumFractionDigits:digits,maximumFractionDigits:digits});};

/** Keep fast candles legible without changing any observed OHLC values.
 * Price overlays are intentionally excluded from the autoscale domain so a
 * distant study level cannot compress the actual candle bodies. */
export function chartPriceDomain(bars:readonly ChartBar[],interval:string){
  if(!bars.length)return {low:0,high:1};
  let low=Infinity,high=-Infinity;
  for(const bar of bars){low=Math.min(low,bar.low);high=Math.max(high,bar.high);}
  const fast=interval.endsWith("s")||interval.endsWith("T")||interval.toLowerCase().includes("tick");
  const range=Math.max(0,high-low);
  const minimumPadding=Math.max(Math.abs(high),Math.abs(low),1)*(fast?0.0000015:0.00002);
  const padding=Math.max(range*(fast?0.045:0.08),minimumPadding,1e-10);
  return {low:Math.max(0,low-padding),high:high+padding};
}

/** A null anchor follows incoming bars; a timestamp holds the historical view. */
export function chartWindow(bars:ChartBar[],anchor:string|null,count:number) {
  if(!bars.length)return {start:0,end:0,bars:[] as ChartBar[]};
  const size=Math.max(1,Math.min(bars.length,Math.round(count)));
  const anchored=anchor===null?bars.length:bars.findLastIndex(bar=>bar.timestamp<=anchor)+1;
  const end=Math.min(bars.length,Math.max(size,anchored));
  const start=end-size;
  return {start,end,bars:bars.slice(start,end)};
}

export function moveChartWindow(bars:ChartBar[],anchor:string|null,count:number,delta:number) {
  if(!bars.length)return null;
  const range=chartWindow(bars,anchor,count);
  const end=Math.max(range.end-range.start,Math.min(bars.length,range.end+Math.round(delta)));
  return end===bars.length?null:bars[end-1].timestamp;
}

export function zoomChartWindow(count:number,direction:number,total:number) {
  if(!total)return 0;
  return Math.min(total,Math.max(Math.min(8,total),Math.round(count*(direction>0?.72:1.38))));
}

/** Preserve candle spacing when panning past the start of loaded history. Blank
 * space is intentional: no fabricated observations are added to the series. */
export function pannableChartWindow(bars:ChartBar[],anchor:string|null,count:number) {
  const slots=Math.max(1,Math.min(Math.max(1,bars.length),Math.round(count)));
  if(!bars.length)return {start:0,end:0,bars:[] as ChartBar[],slots,leadingBlank:0};
  const anchored=anchor===null?bars.length:bars.findLastIndex(bar=>bar.timestamp<=anchor)+1;
  const end=Math.min(bars.length,Math.max(1,anchored));
  const start=Math.max(0,end-slots);
  return {start,end,bars:bars.slice(start,end),slots,leadingBlank:slots-(end-start)};
}

export function movePannableChartWindow(bars:ChartBar[],anchor:string|null,count:number,delta:number) {
  if(!bars.length)return null;
  const end=Math.max(1,Math.min(bars.length,pannableChartWindow(bars,anchor,count).end+Math.round(delta)));
  return end===bars.length?null:bars[end-1].timestamp;
}

/** A future offset is relative to a fixed observed anchor, so inserting older
 * pages or receiving new candles never jumps a panned view. Empty future
 * cells are geometry only (no OHLC, volume, or synthetic timestamps). */
export type ChartViewport={anchor:string|null;future:number};
export const latestChartViewport:ChartViewport={anchor:null,future:0};
export function futureChartWindow(bars:ChartBar[],viewport:ChartViewport,count:number,preserveSlots=false){
 const slots=Math.max(1,preserveSlots?Math.round(count):Math.min(Math.max(1,bars.length),Math.round(count)));
 if(!bars.length)return {start:0,end:0,bars:[] as ChartBar[],slots,leadingBlank:0,trailingBlank:0,virtualEnd:0};
 const anchored=viewport.anchor===null?bars.length:Math.max(1,bars.findLastIndex(b=>Date.parse(b.timestamp)<=Date.parse(viewport.anchor!))+1);
 const virtualEnd=anchored+Math.max(0,viewport.future),end=Math.min(bars.length,virtualEnd),start=Math.min(end,Math.max(0,virtualEnd-slots));
 const trailingBlank=Math.min(slots,Math.max(0,virtualEnd-bars.length));
 return {start,end,bars:bars.slice(start,end),slots,leadingBlank:Math.max(0,slots-(end-start)-trailingBlank),trailingBlank,virtualEnd};
}
export function moveFutureChartWindow(bars:ChartBar[],viewport:ChartViewport,count:number,delta:number,allowFuture:boolean):ChartViewport{
 if(!bars.length)return latestChartViewport;
 const window=futureChartWindow(bars,viewport,count,true);
 // Cap the virtual space, not the data. Panning may show a completely
 // empty future viewport, without allocating fake bars.
 const target=Math.max(1,Math.min(bars.length+(allowFuture?10_000:0),window.virtualEnd+Math.round(delta)));
 if(target===bars.length)return latestChartViewport;
 return {anchor:bars[Math.min(bars.length,target)-1].timestamp,future:Math.max(0,target-bars.length)};
}
