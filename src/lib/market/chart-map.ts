import {isResearchSession} from "./research-calendar";
import {relativeVolume as volumeRatio} from "../facts";
import type {ChartBar} from "./chart-intervals";
import {stockBarDate,stockBarSession,stockSessionMinute,stockSessionDuration} from "./stock-chart-session";

export const mapIntervals=["1m","5m","15m"] as const;
export const mapInterval=(i:string)=>mapIntervals.some(v=>v===i);
export type MapLevel={label:"Prev high"|"Prev low"|"Prev close"|"Pre-mkt high"|"Pre-mkt low"|"Open range high"|"Open range low"|"Open range high (partial)"|"Open range low (partial)";price:number};
export type ChartMapReading={date:string;bars:ChartBar[];previous:MapLevel[];rvol:number|null;volumeAsOf:string|null;source:string;asOf:string};
export const mapDate=stockBarDate;
export const sessionMinute=stockSessionMinute;
export const regularMapBar=(b:ChartBar)=>b.volume>0&&stockBarSession(b.timestamp)==="regular";
export function mergeMapBars(supplement:readonly ChartBar[],chart:readonly ChartBar[]){
 const merged=new Map(supplement.map(b=>[Date.parse(b.timestamp),b]));
 for(const bar of chart)merged.set(Date.parse(bar.timestamp),bar);
 return [...merged.values()].sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
}
/** A missing slot cannot distinguish no trading from missing evidence. */
function sessionPrefix(bars:readonly ChartBar[],date:string,through:number|undefined,step:number,minutes?:number){
 if(!isResearchSession(date)||!Number.isInteger(step)||step<60000||step%60000||through!==undefined&&!Number.isFinite(through))return [];
 const list=bars.filter(b=>mapDate(b.timestamp)===date&&stockBarSession(b.timestamp)==="regular"&&
  (through===undefined||Date.parse(b.timestamp)+step<=through)&&(minutes===undefined||sessionMinute(b.timestamp)<minutes));
 if(!list.length)return [];
 const start=Date.parse(list[0].timestamp);
 if(sessionMinute(list[0].timestamp)!==0||start%60000)return [];
 const duration=stockSessionDuration(list[0].timestamp)*60000;
 const expected=minutes!==undefined?minutes*60000/step:through===undefined?list.length:Math.floor(Math.min(duration,through-start)/step);
 if(list.length!==expected||list.length*step>duration||list.some((b,i)=>Date.parse(b.timestamp)!==start+i*step||
   ![b.open,b.high,b.low,b.close,b.volume].every(n=>Number.isFinite(n)&&n>0)||b.low>Math.min(b.open,b.close)||b.high<Math.max(b.open,b.close)))return [];
 return list;
}
export function sessionVwap(bars:readonly ChartBar[],date:string,step=300000,through?:number){
 let volume=0,weighted=0,approximate=false;
 const values=new Map<number,number>();
 const prefix=sessionPrefix(bars,date,through,step);
 if(prefix.some(b=>b.vwap!==undefined&&(!Number.isFinite(b.vwap)||b.vwap<b.low||b.vwap>b.high)))return {values,value:null,approximate:false};
 for(const b of prefix){
  approximate ||= b.vwap===undefined;
  weighted+=(b.vwap??(b.high+b.low+b.close)/3)*b.volume;volume+=b.volume;
  values.set(Date.parse(b.timestamp),weighted/volume);
 }
 return {values,value:volume?weighted/volume:null,approximate};
}
function extremes(bars:readonly ChartBar[],high:MapLevel["label"],low:MapLevel["label"]):MapLevel[]{
 if(!bars.length)return [];
 return [{label:high,price:Math.max(...bars.map(b=>b.high))},{label:low,price:Math.min(...bars.map(b=>b.low))}];
}
export function previousLevels(bars:readonly ChartBar[],date:string):MapLevel[]{
 const regular=bars.filter(b=>mapDate(b.timestamp)===date&&regularMapBar(b));
 return [...extremes(regular,"Prev high","Prev low"),...(regular.length?[{label:"Prev close" as const,price:regular.at(-1)!.close}]:[])];
}
export function currentLevels(bars:readonly ChartBar[],date:string,through:number,step:number,minutes:15|60=15):MapLevel[]{
 const available=bars.filter(b=>mapDate(b.timestamp)===date&&Date.parse(b.timestamp)+step<=through&&b.volume>0);
 const pre=available.filter(b=>stockBarSession(b.timestamp)==="pre-market");
 const range=sessionPrefix(bars,date,through,step,minutes);
 return [...extremes(pre,"Pre-mkt high","Pre-mkt low"),...extremes(range,"Open range high","Open range low")];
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

const VOLUME_SLOT_MS=300_000;
const BASELINE_SESSIONS=10;

function completeVolumeCurve(bars:readonly ChartBar[],date:string){
 const slots=stockSessionDuration(date+"T17:00:00Z")/5;
 const buckets=new Array<number|null>(slots).fill(null);
 const seen=new Set<number>();
 for(const b of bars){
  const time=Date.parse(b.timestamp);
  if(!Number.isFinite(time)||time%VOLUME_SLOT_MS!==0||
     mapDate(b.timestamp)!==date||stockBarSession(b.timestamp)!=="regular")continue;
  const slot=stockSessionMinute(b.timestamp)/5;
  if(!Number.isInteger(slot)||slot<0||slot>=slots)continue;
  buckets[slot]=!seen.has(slot)&&Number.isFinite(b.volume)&&b.volume>=0?b.volume:null;
  seen.add(slot);
 }
 let total=0;
 return buckets.map(v=>{
  if(v===null){total=NaN;return null;}
  total+=v;
  return Number.isFinite(total)?total:null;
 });
}

export function volumeBaseline(history:readonly ChartBar[],dates:readonly string[]){
 const days=[...new Set(dates)].sort().reverse();
 if(days.length<BASELINE_SESSIONS)return [];
 const byDate=new Map(days.map(d=>[d,[] as ChartBar[]]));
 for(const bar of history)byDate.get(mapDate(bar.timestamp)??"")?.push(bar);
 const curves=days.map(d=>completeVolumeCurve(byDate.get(d)!,d));
 return Array.from({length:78},(_,slot)=>{
  const samples:number[]=[];
  for(const curve of curves){
   const v=curve[slot];
   if(v!=null)samples.push(v);
   if(samples.length===BASELINE_SESSIONS)break;
  }
  return samples.length===BASELINE_SESSIONS
   ?samples.reduce((a,b)=>a+b,0)/BASELINE_SESSIONS:null;
 });
}

export function relativeVolume(
 current:readonly ChartBar[],baseline:readonly (number|null)[],
 date:string,through:number,
){
 if(!Number.isFinite(through))return null;
 const first=current.find(b=>mapDate(b.timestamp)===date&&stockBarSession(b.timestamp)==="regular");
 if(!first)return null;
 const origin=Math.floor(Date.parse(first.timestamp)/60_000)*60_000
  -stockSessionMinute(first.timestamp)*60_000;
 const count=Math.min(stockSessionDuration(first.timestamp)/5,
  Math.floor((through-origin)/VOLUME_SLOT_MS));
 if(count<=0)return null;
 const expected=baseline[count-1];
 if(expected==null||expected<=0)return null;
 const actual=completeVolumeCurve(current,date)[count-1];
 if(actual==null)return null;
 const ratio=volumeRatio(actual,expected);
 return ratio===null?null:{ratio,asOf:new Date(origin+count*VOLUME_SLOT_MS).toISOString()};
}
