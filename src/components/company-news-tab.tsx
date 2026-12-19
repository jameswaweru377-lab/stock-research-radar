"use client";
import {useEffect,useState} from "react";
import type {CompanyNewsFeed,CompanyNewsResult} from "../lib/studio/company-news";

const dateTime=new Intl.DateTimeFormat("en-KE",{timeZone:"Africa/Nairobi",dateStyle:"medium",timeStyle:"short"});
const statusLabel:Record<CompanyNewsFeed["status"],string>={ok:"Available",partial:"Partial coverage",empty:"No recent headlines",unavailable:"Unavailable",denied:"Access denied",quota:"Quota unavailable",disabled:"Disabled",stale:"Stale"};
const date=(value:string)=>dateTime.format(new Date(value))+" EAT";
function FeedStatus({name,feed}:{name:string;feed:CompanyNewsFeed}){
 return <small className="muted">{name}: {statusLabel[feed.status]}{feed.retrievedAt&&Number.isFinite(Date.parse(feed.retrievedAt))?" · Checked "+date(feed.retrievedAt):""}</small>;
}
export function CompanyNewsTab({symbol}:{symbol:string}){
 const [result,setResult]=useState<{symbol:string;data:CompanyNewsResult|null}|null>(null);
 useEffect(()=>{
  const controller=new AbortController();
  void fetch("/api/market/symbol-news?"+new URLSearchParams({symbol,include:"finnhub"}),{cache:"no-store",signal:controller.signal})
   .then(async response=>response.ok?await response.json() as CompanyNewsResult:null)
   .then(data=>{if(!controller.signal.aborted)setResult({symbol,data:data?.symbol===symbol?data:null});})
   .catch(()=>{if(!controller.signal.aborted)setResult({symbol,data:null});});
  return()=>controller.abort();
 },[symbol]);
 const active=result?.symbol===symbol?result:null;
 const data=active?.data;
 return <section id="news" className="radar-overview-section" aria-label={symbol+" news"}>
  <h2>{symbol} news</h2>
  {!active?<p className="muted" role="status">Loading company news…</p>:!data?<p className="muted" role="status">Company news unavailable.</p>:<>
   <div className="flex flex-wrap gap-3" role="status"><FeedStatus name="Alpaca" feed={data.alpaca}/><FeedStatus name="Finnhub" feed={data.finnhub}/></div>
   {data.items.length?<div className="radar-overview-news">{data.items.map((item,i)=><article key={item.publishedAt+":"+i}>
    <small className="muted">{item.publisher} · <time dateTime={item.publishedAt}>{date(item.publishedAt)}</time> · via {item.providers.join(" / ")}{item.unconfirmed?" · Association unconfirmed":""}</small>
    {item.url?<a href={item.url} target="_blank" rel="noreferrer">{item.headline}</a>:<strong>{item.headline}</strong>}
    {item.review&&<small>Review flagged</small>}
   </article>)}</div>:<p className="muted">{data.alpaca.status==="empty"&&data.finnhub.status==="empty"?"No recent company headlines in either covered feed.":"No headlines available from the current feed coverage."}</p>}
   <p className="muted text-xs">Alpaca: up to 72 hours. Finnhub: up to 7 days. Coverage may be incomplete.</p>
  </>}
 </section>;
}
