"use client";
import * as React from "react";
import type {CompanyHeadline,CompanyNewsFeed,CompanyNewsResult} from "../lib/studio/company-news";
const {useEffect,useState}=React;

const dateTime=new Intl.DateTimeFormat("en-KE",{timeZone:"Africa/Nairobi",dateStyle:"medium",timeStyle:"short"});
const dayFormat=new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",day:"numeric",month:"short",year:"numeric"});
const statusLabel:Record<CompanyNewsFeed["status"],string>={ok:"Available",partial:"Partial coverage",empty:"No recent headlines",unavailable:"Unavailable",denied:"Access denied",quota:"Quota unavailable",disabled:"Disabled",stale:"Stale","not-needed":"Not needed · primary coverage sufficient"};
const date=(value:string)=>dateTime.format(new Date(value))+" EAT";
function FeedStatus({name,feed}:{name:string;feed:CompanyNewsFeed}){
 return <small className="muted">{name}: {statusLabel[feed.status]}{feed.retrievedAt&&Number.isFinite(Date.parse(feed.retrievedAt))?" · Checked "+date(feed.retrievedAt):""}</small>;
}
const plural=(n:number,singular:string)=>n+" "+singular+(n===1?"":"s");
function publicationRange(items:CompanyHeadline[]){
 const timestamps=items.map(item=>Date.parse(item.publishedAt)).filter(Number.isFinite);
 if(!timestamps.length)return "Publication dates unavailable";
 const oldest=dayFormat.format(new Date(Math.min(...timestamps))),newest=dayFormat.format(new Date(Math.max(...timestamps)));
 return oldest===newest?oldest:oldest+" – "+newest;
}
function StoryIcon({event}:{event?:string}){
 return <svg className="company-news-icon" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  <path d="M13 6h26l12 12v40H13a4 4 0 0 1-4-4V10a4 4 0 0 1 4-4Z"/><path d="M39 6v13h12"/>
  {event==="Regulatory development"?<><path d="M30 24v23m-8 0h16M18 29h24M18 29l-6 12h12l-6-12ZM42 29l-6 12h12l-6-12Z"/></>:<><path d="M18 29h24M18 37h24M18 45h15"/></>}
 </svg>;
}
function NewsStory({item,featured}:{item:CompanyHeadline;featured:boolean}){
 const priority=item.priority==="high"?"High potential impact":item.priority==="moderate"?"Moderate potential impact":null;
 return <article className="company-news-item" data-featured={featured?"true":undefined} data-priority={item.priority}>
  {featured&&<StoryIcon event={item.eventLabel}/>}
  <div className="company-news-story">
   {(priority||item.eventLabel)&&<div className="company-news-labels">{priority&&<span className="company-news-priority">{priority}</span>}{item.eventLabel&&<span className="company-news-event">{item.eventLabel}</span>}</div>}
   <h3 className="company-news-title">{item.url?<a className="company-news-headline" href={item.url} target="_blank" rel="noreferrer"><span>{item.headline}</span><span aria-hidden="true" className="company-news-arrow">↗</span></a>:<span className="company-news-headline">{item.headline}</span>}</h3>
   <div className="company-news-meta"><time dateTime={item.publishedAt}>{date(item.publishedAt)}</time><span aria-hidden="true">·</span><span>{item.publisher}</span>{item.providers.length>0&&<><span aria-hidden="true">·</span><span>via {item.providers.join(" / ")}</span></>}{item.review&&<span className="company-news-review">Review flagged</span>}{item.unconfirmed&&<span className="company-news-review">Association unconfirmed</span>}</div>
   {item.relatedLinks?.length?<div className="company-news-related">{item.relatedLinks.map(link=><a key={link.url} href={link.url} target="_blank" rel="noreferrer">{link.publisher} ↗</a>)}</div>:null}
  </div>
 </article>;
}
export function CompanyNewsContent({data}:{data:CompanyNewsResult}){
 const {items}=data;
 const limited=[data.alpaca,data.finnhub].some(feed=>feed.status!=="ok"&&feed.status!=="empty"&&feed.status!=="not-needed");
 const high=items.filter(item=>item.priority==="high").length,flagged=items.filter(item=>item.review).length;
 return <>
  {items.length?<><header className="company-news-overview">
   <div><h2 className="company-news-count">{high?plural(high,"high-impact report"):plural(items.length,"report")}</h2><p className="company-news-range">{high>0&&high!==items.length?plural(items.length,"report")+" · ":""}{publicationRange(items)}</p></div>
   <div className="company-news-overview-meta">{flagged>0&&<span className="company-news-flagged">{flagged} flagged for review</span>}<span className="company-news-providers">{data.finnhub.status==="not-needed"?"Alpaca":"Alpaca + Finnhub"}{limited?" · Limited coverage":""}</span></div>
  </header><div className="company-news-list">{items.map((item,i)=><NewsStory key={item.publishedAt+":"+i} item={item} featured={i===0}/>)}</div></>:<p className="muted">{data.alpaca.status==="empty"&&data.finnhub.status==="empty"?"No recent company headlines in either covered feed.":limited?"No potentially market-relevant headlines found in available coverage.":"No potentially market-relevant headlines found in the current feed coverage."}</p>}
  <div className="company-news-footer">
   <details className="company-news-coverage">
    <summary>{limited?"Some news coverage unavailable":"Coverage details"}<span aria-hidden="true">⌄</span></summary>
    <div className="company-news-status" role="status"><FeedStatus name="Alpaca" feed={data.alpaca}/><FeedStatus name="Finnhub" feed={data.finnhub}/></div>
    <p className="muted">Alpaca: up to 72 hours. Finnhub: up to 7 days when primary coverage is insufficient. Coverage may be incomplete. Similar reports are grouped conservatively.</p>
   </details>
   <small className="company-news-disclaimer">Potential impact, not a verified price reaction.</small>
  </div>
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
