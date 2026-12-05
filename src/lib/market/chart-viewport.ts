import type { ChartBar } from "./chart-intervals";

/** Work in CSS pixels, not a scaled desktop canvas. */
export function chartGeometry(width:number,height:number,volume:boolean) {
  const left=10, right=Math.max(left+1,width-(width<480?78:100)), top=16;
  const volumeBottom=height-34;
  const priceBottom=volume?volumeBottom-Math.max(58,Math.round(height*.18)):volumeBottom;
  return {width,height,left,right,top,priceBottom,volumeBottom,capacity:Math.max(8,Math.floor((right-left)/7))};
}

export const chartPrice=(value:number)=>value.toLocaleString("en-US",{
  minimumFractionDigits:2,
  maximumFractionDigits: value<.01?10:value<1?6:value<10?4:2,
});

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
