"use client";
import { useEffect,useState } from "react";
import type { SecResearchResult } from "../lib/sec/service";
import type { ChartBar } from "../lib/market/chart-intervals";
import type { DisplayQuote } from "../lib/market/display-quote";
import { researchProfiles } from "../lib/data/seed";
import { chartRanges, rangeCutoff, type ChartRange } from "../lib/market/chart-tools";
import { lastCompletedSipSession } from "../lib/studio/market-session";
import { officialCalendar } from "../lib/calendar/earnings";

type Research = Extract<SecResearchResult,{status:"ok"}>;
type SymbolReading = {symbol:string;sec:Research|null;bars:ChartBar[];source:string|null};
const cache = new Map<string,{readAt:number;value:SymbolReading}>();
/** One SEC issuer and one bounded daily history request, only when the symbol detail is shown. */
export function useSymbolResearch(symbol:string,enabled=true) {
  const [reading,setReading]=useState<SymbolReading|null>(null);
  useEffect(()=>{
    if(!enabled)return;
    const controller=new AbortController(),prior=cache.get(symbol);
    async function load(){
      if(prior&&Date.now()-prior.readAt<300_000){setReading(prior.value);return;}
      const get=async(url:string)=>{try{const res=await fetch(url,{signal:controller.signal,cache:"no-store"});return res.ok?await res.json():null;}catch{return null;}};
      const [sec,daily]=await Promise.all([get("/api/sec/"+encodeURIComponent(symbol)),get("/api/market/chart?"+new URLSearchParams({symbol,interval:"1d",range:"recent",feed:"delayed_sip"}))]);
      if(controller.signal.aborted)return;
      const value:SymbolReading={symbol,sec:sec?.status==="ok"&&sec.symbol===symbol?sec:null,bars:daily?.status==="ok"&&Array.isArray(daily.bars)?daily.bars.filter((b:ChartBar)=>b.timestamp.slice(0,10)<=(lastCompletedSipSession(new Date())??"")):[],source:daily?.source??null};
      if(cache.size>=16)cache.clear();cache.set(symbol,{readAt:Date.now(),value});setReading(value);
    }
    void load();return()=>controller.abort();
  },[symbol,enabled]);
  return reading?.symbol===symbol?reading:null;
}
export const compactNumber=(n:number)=>new Intl.NumberFormat("en-US",{notation:"compact",maximumFractionDigits:2}).format(n);
export const displayPrice=(n:number|null|undefined)=>n==null?"Unavailable":n.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:n<1?6:2});
export const signedValue=(n:number|null|undefined,suffix="")=>n==null||!Number.isFinite(n)?"—":(n>0?"+":n<0?"−":"")+(suffix==="%"?Math.abs(n).toFixed(2):displayPrice(Math.abs(n)))+suffix;
export const movement=(n:number|null|undefined)=>n==null||n===0?undefined:n>0?"up":"down";
export function symbolIdentity(symbol:string,sec:Research|null|undefined){
  const profile=researchProfiles.find(p=>p.symbol===symbol);
  return {name:sec?.company??profile?.name??symbol,exchange:sec?.identity?.listings.find(l=>l.symbol===symbol)?.exchange,sector:profile?.sector,industry:profile?.industry??sec?.identity?.sicDescription,cik:sec?.cik};
}
export function symbolFacts(sec:Research|null|undefined,quote:DisplayQuote|null|undefined){
  if(!sec)return [];
  const annual=(metric:string)=>sec.history[metric]?.find(f=>f.fiscalPeriod==="FY"&&f.unit==="USD");
  const shares=sec.ownership?.latest;
  const age=shares&&quote?(Date.parse(quote.date)-Date.parse(shares.asOf))/86400000:-1;
  const cap=shares&&quote&&age>=0&&age<=120&&shares.filed<=quote.date&&sec.identity?.entityType==="operating"&&sec.identity.listings.length===1?quote.price*shares.shares:null;
  const items=[{label:"Market cap",value:cap===null?null:compactNumber(cap)+" USD"},{label:"Revenue (FY)",value:annual("revenue")?compactNumber(annual("revenue")!.value)+" USD":null},{label:"Net income (FY)",value:annual("netIncome")?compactNumber(annual("netIncome")!.value)+" USD":null}];
  return items.filter((item):item is {label:string;value:string}=>item.value!==null);
}
export function periodReturn(bars:readonly ChartBar[],range:ChartRange):number|null {
  const last=bars.at(-1);
  if(!last||last.close<=0)return null;
  const cutoff=rangeCutoff(last.timestamp,range);
  const first=range==="All"?bars[0]:bars.findLast(bar=>Date.parse(bar.timestamp)<=cutoff);
  if(!first||first===last||first.close<=0||!Number.isFinite(first.close)||!Number.isFinite(last.close))return null;
  if(range!=="All"&&cutoff-Date.parse(first.timestamp)>7*86400000)return null;
  return (last.close/first.close-1)*100;
}
export const performanceRanges=chartRanges.filter(r=>["5D","1M","3M","6M","YTD","1Y"].includes(r));
export function PerformanceChips({bars,source}:{bars:ChartBar[];source?:string|null}){
 return <div className="radar-performance-chips" aria-label="Historical performance">{performanceRanges.map(r=>{const change=periodReturn(bars,r);return change===null?null:<div key={r}><span>{r==="5D"?"1W":r}</span><strong data-move={movement(change)}>{signedValue(change,"%")}</strong></div>;})}{source&&<small className="muted">{source} · split-adjusted daily bars</small>}</div>;
}
export function SymbolFacts({facts}:{facts:{label:string;value:string}[]}){
 return <dl className="radar-symbol-facts">{facts.map(f=><div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>;
}
export function UpcomingEarnings({symbol}:{symbol:string}){
 const next=officialCalendar(new Date()).find(row=>row.symbol===symbol&&row.kind.toLowerCase().includes("earnings"));
 return next?<p>Next earnings: <a href={next.url} target="_blank" rel="noreferrer">{new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",dateStyle:"medium",timeStyle:"short"}).format(new Date(next.scheduledAt))} EAT</a></p>:null;
}
