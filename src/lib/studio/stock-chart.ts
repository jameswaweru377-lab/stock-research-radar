import type { ClosePoint, PerformanceEvidence, ReturnPeriod } from "./types";
import type { TechnicalBar } from "./technical";

export type StockChartPeriod = ReturnPeriod | "ytd";
export const chartPeriods: { key: StockChartPeriod; label: string; name: string }[] = [
  {key:"1d",label:"1D",name:"1 completed session"}, {key:"1w",label:"1W",name:"1 week"},
  {key:"1m",label:"1M",name:"1 month"}, {key:"3m",label:"3M",name:"3 months"},
  {key:"6m",label:"6M",name:"6 months"}, {key:"ytd",label:"YTD",name:"Year to date"},
  {key:"1y",label:"1Y",name:"1 year"},
];
const DAY=86_400_000;
const finite=(n:unknown):n is number=>typeof n==="number"&&Number.isFinite(n);
const validPrice=(n:unknown):n is number=>finite(n)&&n>0;
const validDate=(d:unknown):d is string=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
function validPoints(points:unknown,asOf:string,latest:number):points is ClosePoint[]{
  if(!Array.isArray(points)||points.length===0||points.length>280)return false;
  let previous="";
  for(const p of points){
    if(!p||!validDate(p.date)||p.date<=previous||p.date>asOf||!validPrice(p.close))return false;
    previous=p.date;
  }
  return previous===asOf&&points.at(-1)?.close===latest;
}
function validBar(bar:TechnicalBar):boolean {
  return [bar.open,bar.high,bar.low,bar.close].every(validPrice)&&
    bar.high>=Math.max(bar.open,bar.low,bar.close)&&bar.low<=Math.min(bar.open,bar.high,bar.close)&&finite(bar.volume)&&bar.volume>=0;
}
/** Never construct OHLCV from closing prices or interpolate missing sessions. */
export function chartSeries(evidence:PerformanceEvidence|null):{points:ClosePoint[];candles:TechnicalBar[]}{
  if(!evidence||!["ok","partial","stale"].includes(evidence.status)||!validDate(evidence.asOf)||!validPrice(evidence.latestClose))return {points:[],candles:[]};
  const {asOf,latestClose,chartBars,points}=evidence;
  const candles=validPoints(chartBars,asOf,latestClose)&&chartBars.every(validBar)?chartBars:[];
  return {points:candles.length?candles.map(({date,close})=>({date,close})):validPoints(points,asOf,latestClose)?points:[],candles};
}
function periodBoundary(day:string,period:StockChartPeriod):string{
  const last=new Date(day);
  if(period==="ytd")return (last.getUTCFullYear()-1)+"-12-31";
  if(period==="1w")return new Date(last.getTime()-7*DAY).toISOString().slice(0,10);
  const months=period==="1m"?1:period==="3m"?3:period==="6m"?6:12;
  const target=new Date(Date.UTC(last.getUTCFullYear(),last.getUTCMonth()-months,1));
  const lastOfMonth=new Date(Date.UTC(target.getUTCFullYear(),target.getUTCMonth()+1,0)).getUTCDate();
  target.setUTCDate(Math.min(last.getUTCDate(),lastOfMonth));
  return target.toISOString().slice(0,10);
}
export function selectChartPeriod<T extends ClosePoint>(points:T[],period:StockChartPeriod):T[]{
  if(!points.length)return [];
  if(period==="1d")return points.slice(-2);
  const boundary=periodBoundary(points.at(-1)!.date,period);
  const baseline=points.findLast(p=>p.date<=boundary&&(Date.parse(boundary)-Date.parse(p.date))<=7*DAY);
  return points.filter(p=>p.date>=(baseline?.date??boundary));
}
export function chartReturn(evidence:PerformanceEvidence|null,period:StockChartPeriod):number|null{
  if(!evidence||!["ok","partial","stale"].includes(evidence.status)||!validPrice(evidence.latestClose)||!validDate(evidence.asOf))return null;
  const value=period==="ytd"?evidence.yearToDate:evidence.returns?.[period];
  return finite(value)?value:null;
}
export function deltaFromReturn(close:number|null,changePercent:number|null):number|null{
  if(!validPrice(close)||!finite(changePercent)||changePercent<=-100)return null;
  const delta=close-close/(1+changePercent/100);
  return finite(delta)?delta:null;
}
