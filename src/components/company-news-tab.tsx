"use client";
import * as React from "react";
import type {CompanyNewsFeed,CompanyNewsResult} from "../lib/studio/company-news";
const {useEffect,useState}=React;

const dateTime=new Intl.DateTimeFormat("en-KE",{timeZone:"Africa/Nairobi",dateStyle:"medium",timeStyle:"short"});
const dayFormat=new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",day:"numeric",month:"long",year:"numeric"});
const timeFormat=new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const statusLabel:Record<CompanyNewsFeed["status"],string>={ok:"Available",partial:"Partial coverage",empty:"No recent headlines",unavailable:"Unavailable",denied:"Access denied",quota:"Quota unavailable",disabled:"Disabled",stale:"Stale"};
const date=(value:string)=>dateTime.format(new Date(value))+" EAT";
function FeedStatus({name,feed}:{name:string;feed:CompanyNewsFeed}){
 return <small className="muted">{name}: {statusLabel[feed.status]}{feed.retrievedAt&&Number.isFinite(Date.parse(feed.retrievedAt))?" · Checked "+date(feed.retrievedAt):""}</small>;
}
export function CompanyNewsContent({data}:{data:CompanyNewsResult}){
 const {items}=data;
 const limited=[data.alpaca,data.finnhub].some(feed=>feed.status!=="ok"&&feed.status!=="empty");
 return <>
  {items.length?<div className="company-news-list">{items.map((item,i)=>{
   const day=dayFormat.format(new Date(item.publishedAt));
   const startsDay=i===0||day!==dayFormat.format(new Date(items[i-1].publishedAt));
   return <React.Fragment key={item.publishedAt+":"+i}>
    {startsDay&&<h3 className="company-news-day">{day}</h3>}
    <article className="company-news-item" data-latest={item.priority==="high"&&i===0?"true":undefined}>
     {item.priority&&<small className="company-news-priority" data-priority={item.priority}>{item.priority==="high"?"High":"Moderate"} potential impact · {item.eventLabel}</small>}
     {item.url?<a className="company-news-headline" href={item.url} target="_blank" rel="noreferrer"><span>{item.headline}</span><span aria-hidden="true" className="company-news-arrow">↗</span></a>:<strong className="company-news-headline">{item.headline}</strong>}
     <div className="company-news-meta"><span>{item.publisher}</span><span aria-hidden="true">·</span><time dateTime={item.publishedAt}>{timeFormat.format(new Date(item.publishedAt))} EAT</time><span aria-hidden="true">·</span><span>via {item.providers.join(" / ")}</span></div>
     {item.relatedLinks?.length?<div className="company-news-related">{item.relatedLinks.map(link=><a key={link.url} href={link.url} target="_blank" rel="noreferrer">{link.publisher} ↗</a>)}</div>:null}
     {(item.unconfirmed||item.review)&&<small className="company-news-review">{[item.unconfirmed?"Association unconfirmed":null,item.review?"Review flagged":null].filter(Boolean).join(" · ")}</small>}
    </article>
   </React.Fragment>;
  })}</div>:<p className="muted">{data.alpaca.status==="empty"&&data.finnhub.status==="empty"?"No recent company headlines in either covered feed.":limited?"No potentially market-relevant headlines found in available coverage.":"No potentially market-relevant headlines found in the current feed coverage."}</p>}
  <details className="company-news-coverage">
   <summary>{limited?"Some news coverage unavailable":"Coverage details"}</summary>
   <div className="company-news-status" role="status"><FeedStatus name="Alpaca" feed={data.alpaca}/><FeedStatus name="Finnhub" feed={data.finnhub}/></div>
   <p className="muted">Alpaca: up to 72 hours. Finnhub: up to 7 days. Coverage may be incomplete. Potential impact is estimated from headlines and does not establish a price reaction. Similar reports are grouped conservatively.</p>
  </details>
 </>;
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
 return <section id="news" className="radar-overview-section company-news" aria-label={symbol+" news"}>
  {!active?<p className="muted" role="status">Loading company news…</p>:!data?<p className="muted" role="status">Company news unavailable.</p>:<CompanyNewsContent data={data}/>}
 </section>;
}
