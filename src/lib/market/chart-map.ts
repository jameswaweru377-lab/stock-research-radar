import {relativeVolume as volumeRatio} from "../facts";
import type {ChartBar} from "./chart-intervals";
import {stockBarDate,stockBarSession,stockSessionMinute,stockSessionDuration} from "./stock-chart-session";

export const mapIntervals=["1m","5m","15m"] as const;
export const mapInterval=(i:string)=>mapIntervals.some(v=>v===i);
export type MapLevel={label:"Prev high"|"Prev low"|"Prev close"|"Pre-mkt high"|"Pre-mkt low"|"Open range high"|"Open range low";price:number};
export type ChartMapReading={date:string;bars:ChartBar[];previous:MapLevel[];rvol:number|null;volumeAsOf:string|null;source:string;asOf:string};
export const mapDate=(stamp:string,crypto:boolean)=>crypto?stamp.slice(0,10):stockBarDate(stamp);
export function sessionMinute(stamp:string,crypto:boolean){
 const date=new Date(stamp);
 if(crypto)return date.getUTCHours()*60+date.getUTCMinutes();
 return stockSessionMinute(stamp);
}
export const regularMapBar=(b:ChartBar,crypto:boolean)=>b.volume>0&&(crypto||stockBarSession(b.timestamp)==="regular");
export function mergeMapBars(supplement:readonly ChartBar[],chart:readonly ChartBar[]){
 const merged=new Map(supplement.map(b=>[Date.parse(b.timestamp),b]));
 for(const bar of chart)merged.set(Date.parse(bar.timestamp),bar);
 return [...merged.values()].sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
}
export function sessionVwap(bars:readonly ChartBar[],date:string,crypto:boolean){
 let volume=0,weighted=0,approximate=false;
 const values=new Map<number,number>();
 for(const b of bars){
  if(mapDate(b.timestamp,crypto)!==date||!regularMapBar(b,crypto))continue;
  const exact=b.vwap!==undefined;
  approximate ||= !exact;
  weighted+=(b.vwap??(b.high+b.low+b.close)/3)*b.volume;volume+=b.volume;
  values.set(Date.parse(b.timestamp),weighted/volume);
 }
 return {values,value:volume?weighted/volume:null,approximate};
}
function extremes(bars:readonly ChartBar[],high:MapLevel["label"],low:MapLevel["label"]):MapLevel[]{
 if(!bars.length)return [];
 return [{label:high,price:Math.max(...bars.map(b=>b.high))},{label:low,price:Math.min(...bars.map(b=>b.low))}];
}
export function previousLevels(bars:readonly ChartBar[],date:string,crypto:boolean):MapLevel[]{
 const regular=bars.filter(b=>mapDate(b.timestamp,crypto)===date&&regularMapBar(b,crypto));
 return [...extremes(regular,"Prev high","Prev low"),...(regular.length?[{label:"Prev close" as const,price:regular.at(-1)!.close}]:[])];
}
export function currentLevels(bars:readonly ChartBar[],date:string,crypto:boolean,through:number,step:number):MapLevel[]{
 if(crypto)return [];
 const available=bars.filter(b=>mapDate(b.timestamp,false)===date&&Date.parse(b.timestamp)+step<=through&&b.volume>0);
 const pre=available.filter(b=>stockBarSession(b.timestamp)==="pre-market");
 const range=available.filter(b=>stockBarSession(b.timestamp)==="regular"&&sessionMinute(b.timestamp,false)<15);
 // Do not publish an opening range before the entire first 15 minutes are observable.
 const openingComplete=range.length>0&&sessionMinute(new Date(through).toISOString(),false)>=15;
 return [...extremes(pre,"Pre-mkt high","Pre-mkt low"),...(openingComplete?extremes(range,"Open range high","Open range low"):[])];
}
/** Select closest levels first; omit labels colliding with the live tag or another label. */
export function visibleMapLevels(levels:readonly MapLevel[],price:number,y:(p:number)=>number,top:number,bottom:number,blocked:number[]=[]){
 const occupied=[y(price),...blocked],selected:MapLevel[]=[];
 for(const level of [...levels].sort((a,b)=>Math.abs(a.price-price)-Math.abs(b.price-price))){
  const py=y(level.price);
  if(py<top+10||py>bottom-10||occupied.some(v=>Math.abs(v-py)<24))continue;
  occupied.push(py);selected.push(level);
 }
 return selected.slice(0,7);
}
/** Precompute cumulative five-minute curves once per symbol/session date. */
export function volumeBaseline(history:readonly ChartBar[],dates:readonly string[],crypto:boolean){
 const slots=crypto?288:78,byDate=new Map(dates.map(d=>[d,new Array<number>(slots).fill(0)]));
 for(const bar of history){
  const curve=byDate.get(mapDate(bar.timestamp,crypto)??"");
  if(!curve||!regularMapBar(bar,crypto))continue;
  const index=Math.floor(sessionMinute(bar.timestamp,crypto)/5);
  if(index>=0&&index<slots)curve[index]+=bar.volume;
 }
 const curves=[...byDate.values()];
 for(const curve of curves)for(let i=1;i<slots;i++)curve[i]+=curve[i-1];
 return curves.length===10&&curves.every(c=>c.at(-1)!>0)?Array.from({length:slots},(_,i)=>curves.every(c=>c[i]>0)?curves.reduce((sum,c)=>sum+c[i],0)/10:null):[];
}
/** Compare completed time buckets only, each from the same provider/feed. */
export function relativeVolume(current:readonly ChartBar[],baseline:readonly (number|null)[],date:string,crypto:boolean,through:number){
 const eligible=current.filter(b=>mapDate(b.timestamp,crypto)===date&&regularMapBar(b,crypto)&&Date.parse(b.timestamp)+300000<=through);
 if(!eligible.length)return null;
 const first=eligible[0].timestamp,origin=Date.parse(first)-sessionMinute(first,crypto)*60000;
 const completedSlots=Math.min(crypto?288:stockSessionDuration(first)/5,Math.floor((through-origin)/300000));
 const expected=baseline[completedSlots-1];
 if(!expected)return null;
 const ratio=volumeRatio(eligible.reduce((sum,b)=>sum+b.volume,0),expected);
 if(ratio===null)return null;
 return {ratio,asOf:new Date(origin+completedSlots*300000).toISOString()};
}
