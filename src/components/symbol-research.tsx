"use client";
import { sharedFetch } from "../lib/shared-fetch";
import { useEffect,useState } from "react";
import type { SecResearchResult } from "../lib/sec/service";
import type { ChartBar } from "../lib/market/chart-intervals";
import type { SecFinancialFact } from "../lib/sec/types";
import type { SnapshotSymbolRow } from "../lib/market/listing-snapshot";
import type { DisplayQuote } from "../lib/market/display-quote";
import { researchProfiles } from "../lib/data/seed";
import { chartRanges, type ChartRange } from "../lib/market/chart-tools";
import { lastCompletedSipSession } from "../lib/studio/market-session";
import { officialCalendar } from "../lib/calendar/earnings";

type Research = Extract<SecResearchResult,{status:"ok"}>;
type SymbolReading = {symbol:string;session:string|null;sec:Research|null;bars:ChartBar[];source:string|null;historyLoaded:boolean;secLoaded:boolean};
const cache = new Map<string,{readAt:number;value:SymbolReading}>();
/** One SEC association and one completed-session history request. Render each independently. */
export function useSymbolResearch(symbol:string,enabled=true,session?:string) {
  const completed=session??lastCompletedSipSession(new Date()),key=symbol+"|"+completed;
  const [reading,setReading]=useState<SymbolReading|null>(null);
  useEffect(()=>{
    if(!enabled)return;
    const controller=new AbortController(),prior=cache.get(key);
    if(prior&&Date.now()-prior.readAt<300_000){void Promise.resolve().then(()=>{if(!controller.signal.aborted)setReading(prior.value);});return()=>controller.abort();}
    let value:SymbolReading={symbol,session:completed,sec:null,bars:[],source:null,historyLoaded:false,secLoaded:false};
    const get=async(url:string)=>{try{const res=await sharedFetch(url,{signal:controller.signal,cache:"no-store"});return res.ok?await res.json():null;}catch{return null;}};
    const publish=(changes:Partial<SymbolReading>)=>{
      if(controller.signal.aborted)return;
      value={...value,...changes};setReading(value);
      if(value.historyLoaded&&value.secLoaded&&(value.bars.length||value.sec)){if(cache.size>=16)cache.clear();cache.set(key,{readAt:Date.now(),value});}
    };
    void get("/api/sec/"+encodeURIComponent(symbol)+"?overview=1").then(sec=>publish({sec:sec?.status==="ok"&&sec.symbol===symbol?sec:null,secLoaded:true}));
    if(completed)void get("/api/market/overview-history?"+new URLSearchParams({symbol,kind:"daily",session:completed})).then(daily=>publish({bars:daily?.status==="ok"&&daily.session===completed&&Array.isArray(daily.bars)?daily.bars:[],source:daily?.source??null,historyLoaded:true}));
    else void Promise.resolve().then(()=>publish({historyLoaded:true}));
    return()=>controller.abort();
  },[symbol,enabled,completed,key]);
  return reading?.symbol===symbol&&reading.session===completed?reading:null;
}
export const compactNumber=(n:number)=>new Intl.NumberFormat("en-US",{notation:"compact",maximumFractionDigits:2}).format(n);
export const displayPrice=(n:number|null|undefined)=>n==null?"Unavailable":n.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:n<1?6:2});
export const signedValue=(n:number|null|undefined,suffix="")=>n==null||!Number.isFinite(n)?"—":(n>0?"+":n<0?"−":"")+(suffix==="%"?Math.abs(n).toFixed(2):displayPrice(Math.abs(n)))+suffix;
export const movement=(n:number|null|undefined)=>n==null||n===0?undefined:n>0?"up":"down";
export function symbolIdentity(symbol:string,sec:Research|null|undefined,listing?:SnapshotSymbolRow){
  const profile=researchProfiles.find(p=>p.symbol===symbol);
  return {name:sec?.company??listing?.name??profile?.name??symbol,exchange:sec?.identity?.listings.find(l=>l.symbol===symbol)?.exchange??listing?.exchange,sector:listing?.sector??profile?.sector,industry:profile?.industry??sec?.identity?.sicDescription,cik:sec?.cik??listing?.cik};
}
const duration=(fact:SecFinancialFact)=>fact.start?(Date.parse(fact.end)-Date.parse(fact.start))/86400000:-1;
function reportedFacts(sec:Research,metric:string,unit:string,asOf:string){
 return (sec.history[metric]??[]).filter(f=>f.unit===unit&&f.end<=asOf&&f.filed<=asOf&&Number.isFinite(f.value)).sort((a,b)=>b.end.localeCompare(a.end)||b.filed.localeCompare(a.filed));
}
/** Four standalone, contiguous reported quarters are required for trailing EPS.
 * Fall back to a clearly named FY figure, never manufacture a missing quarter. */
export function reportedEps(sec:Research,asOf:string){
 const eps=reportedFacts(sec,"dilutedEps","USD/shares",asOf);
 const quarters=[...new Map(eps.filter(f=>duration(f)>=70&&duration(f)<=110).reverse().map(f=>[f.end,f])).values()].sort((a,b)=>b.end.localeCompare(a.end)).slice(0,4);
 const adjacent=quarters.length===4&&quarters.slice(0,3).every((f,i)=>{const gap=(Date.parse(f.start!)-Date.parse(quarters[i+1].end))/86400000;return gap>=0&&gap<=7;});
 if(adjacent&&(Date.parse(asOf)-Date.parse(quarters[0].end))/86400000<=180)return {basis:"TTM",value:quarters.reduce((sum,f)=>sum+f.value,0),asOf:quarters[0].end};
 const annual=eps.find(f=>duration(f)>=330&&duration(f)<=380);
 if(!annual)return null;
 const derived=derivedTtm(eps,annual);
 if(derived&&(Date.parse(asOf)-Date.parse(derived.asOf))/86400000<=180)return derived;
 return {basis:"FY",value:annual.value,asOf:annual.end};
}
const days=(a:string,b:string)=>(Date.parse(a)-Date.parse(b))/86400000;
/** Companies file no standalone Q4, so four contiguous quarters rarely exist.
 * The usual derivation is latest FY + current year-to-date − the same year-to-date a
 * year earlier, each taken as reported. Per-share figures are not strictly additive
 * when the share count moves, so this is a close estimate, still labelled TTM. */
function derivedTtm(eps:SecFinancialFact[],annual:SecFinancialFact){
 const ytd=eps.find(f=>f.start&&f.end>annual.end&&duration(f)>=70&&duration(f)<=300&&Math.abs(days(f.start,annual.end))<=7);
 if(!ytd)return null;
 const prior=eps.find(f=>f.start&&Math.abs(duration(f)-duration(ytd))<=10&&Math.abs(days(ytd.end,f.end)-365)<=10&&Math.abs(days(f.start,annual.start!))<=7);
 if(!prior)return null;
 return {basis:"TTM",value:annual.value+ytd.value-prior.value,asOf:ytd.end};
}
export function symbolFacts(sec:Research|null|undefined,quote:DisplayQuote|null|undefined){
  if(!sec)return [];
  const asOf=quote?.date??sec.retrievedAt.slice(0,10);
  const annual=(metric:string)=>reportedFacts(sec,metric,"USD",asOf).find(f=>duration(f)>=330&&duration(f)<=380);
  const shares=sec.ownership?.latest;
  const age=shares&&quote?(Date.parse(quote.date)-Date.parse(shares.asOf))/86400000:-1;
  const cap=shares&&quote&&shares.shares>0&&age>=0&&age<=120&&shares.filed<=quote.date&&sec.identity?.entityType==="operating"&&sec.identity.listings.length===1?quote.price*shares.shares:null;
  const eps=reportedEps(sec,asOf),revenue=annual("revenue"),income=annual("netIncome");
  const ratio=eps&&quote&&eps.value>0&&(Date.parse(quote.date)-Date.parse(eps.asOf))/86400000<=500?quote.price/eps.value:null;
  return [
   ...(cap!==null?[{label:"Market cap (est.)",value:compactNumber(cap)+" USD",asOf:shares!.asOf}]:[]),
   ...(ratio!==null&&eps?[{label:"P/E ("+eps.basis+")",value:ratio.toFixed(2)+"×",asOf:eps.asOf}]:[]),
   ...(eps?[{label:"EPS ("+eps.basis+", diluted)",value:eps.value.toFixed(2)+" USD",asOf:eps.asOf}]:[]),
   ...(revenue?[{label:"Revenue (FY)",value:compactNumber(revenue.value)+" USD",asOf:revenue.end}]:[]),
   ...(income?[{label:"Net income (FY)",value:compactNumber(income.value)+" USD",asOf:income.end}]:[])
  ];
}
/** Use the same baseline for range returns and chart points; five days means
 * five completed trading sessions, not five calendar days. */
export function periodSeries(bars:readonly ChartBar[],range:ChartRange):ChartBar[]{
 const last=bars.at(-1);if(!last||bars.length<2)return [];
 if(range==="All")return [...bars];
 const sessions:Partial<Record<ChartRange,number>>={"1D":1,"5D":5,"1M":21,"3M":63,"6M":126,"1Y":252,"2Y":504,"5Y":1260};
 // The provider returns one verified daily close per observed trading session.
 // Include the baseline close, so N sessions requires N+1 daily closes.
 const count=sessions[range];
 if(count!==undefined)return bars.length>count?bars.slice(-(count+1)):[];
 if(range==="YTD"){
  const priorYear=String(Number(last.timestamp.slice(0,4))-1);
  const first=bars.findLastIndex(bar=>bar.timestamp.slice(0,4)===priorYear);
  return first>=0&&first<bars.length-1?bars.slice(first):[];
 }
 return [];
}
/** Daily closes with today's price added as the latest point, so period returns end at the headline price.
 * Only when today's previous close is the last daily close; a split or adjustment between them keeps the closes alone. */
export function withLivePoint(bars:readonly ChartBar[],move:{session:string;previousClose:number;delta:number}|null):readonly ChartBar[]{
 const last=bars.at(-1),price=move?move.previousClose+move.delta:NaN;
 if(!move||!last||move.session<=last.timestamp.slice(0,10)||!(price>0)||!(last.close>0)||Math.abs(move.previousClose/last.close-1)>0.005)return bars;
 return [...bars,{timestamp:move.session+"T00:00:00Z",open:price,high:price,low:price,close:price,volume:0}];
}
export function periodReturn(bars:readonly ChartBar[],range:ChartRange):number|null {
 const series=periodSeries(bars,range),first=series[0],last=series.at(-1);
 if(!first||!last||first.close<=0||last.close<=0||!Number.isFinite(first.close)||!Number.isFinite(last.close))return null;
 return (last.close/first.close-1)*100;
}
export const performanceRanges=chartRanges.filter(r=>["5D","1M","3M","6M","YTD","1Y"].includes(r));
export function PerformanceChips({bars,source}:{bars:ChartBar[];source?:string|null}){
 return <div className="radar-performance-chips" aria-label="Historical performance">{performanceRanges.map(r=>{const change=periodReturn(bars,r);return change===null?null:<div key={r}><span>{r==="5D"?"1W":r}</span><strong data-move={movement(change)}>{signedValue(change,"%")}</strong></div>;})}{source&&<small className="muted">{source}</small>}</div>;
}
export function SymbolFacts({facts}:{facts:{label:string;value:string;asOf?:string}[]}){
 return <dl className="radar-symbol-facts">{facts.map(f=><div key={f.label}><dt>{f.label}</dt><dd>{f.value}{f.asOf&&<small className="muted block">{f.asOf}</small>}</dd></div>)}</dl>;
}
export function UpcomingEarnings({symbol}:{symbol:string}){
 const next=officialCalendar(new Date()).find(row=>row.symbol===symbol&&row.kind.toLowerCase().includes("earnings"));
 return next?<p>Next earnings: <a href={next.url} target="_blank" rel="noreferrer">{new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",dateStyle:"medium",timeStyle:"short"}).format(new Date(next.scheduledAt))} EAT</a></p>:null;
}
