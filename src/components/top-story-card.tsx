"use client";
import {useEffect,useState,type ReactNode} from "react";
import Link from "next/link";
import {useWatchlist} from "../lib/use-watchlist";
import {useSessionQuotes} from "./use-session-quotes";
import {marketSessionState} from "../lib/studio/market-session";
import type {TopStory,MarketTopStory} from "../lib/studio/top-story";
const dateTime=new Intl.DateTimeFormat("en-KE",{timeZone:"Africa/Nairobi",dateStyle:"medium",timeStyle:"short"});
const published=(iso:string)=>dateTime.format(new Date(iso))+" EAT";
function useTopStory(){
 const watchlist=useWatchlist(),key=watchlist.join(",");
 const [result,setResult]=useState<{story:TopStory|null;marketStory:MarketTopStory|null}>({story:null,marketStory:null});
 useEffect(()=>{
  const c=new AbortController();
  const run=async()=>{try{const r=await fetch("/api/account/research/top-story",{method:"POST",credentials:"same-origin",cache:"no-store",signal:c.signal,headers:{"Content-Type":"application/json"},body:JSON.stringify({watchlist:watchlist.slice(0,40)})});const d:unknown=r.ok?await r.json():null;if(!c.signal.aborted&&d&&typeof d==="object"&&(d as {status?:string}).status==="ok"){const data=d as {story:TopStory|null;marketStory?:MarketTopStory|null};setResult({story:data.story,marketStory:data.marketStory??null});}else if(!c.signal.aborted)setResult({story:null,marketStory:null});}catch{if(!c.signal.aborted)setResult({story:null,marketStory:null});}};
  let id:ReturnType<typeof setTimeout>;
  const loop=async()=>{if(document.visibilityState==="visible")await run();if(c.signal.aborted)return;
   const state=marketSessionState(new Date()),active=state==="regular"||state==="pre-market"||state==="after-hours";
   id=setTimeout(()=>void loop(),(active?10:30)*60_000);
  };
  void loop();
  return()=>{c.abort();clearTimeout(id);};
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[key]);
 return result;
}
/** A selected headline from available Alpaca and Finnhub news. */
export function TopStoryBody({fallback}:{fallback:ReactNode}){
 const {story,marketStory}=useTopStory(),quote=useSessionQuotes(story?[story.symbol]:[],60_000)[story?.symbol??""];
 const move=quote?.changePercent;
 return <div className="top-story">
  <h2>Top story today</h2>
  {story?<>
   <p className="top-story-headline">{story.url?<a href={story.url} target="_blank" rel="noreferrer">{story.headline}</a>:story.headline}</p>
   <small className="top-story-meta"><Link href={"/stocks/"+encodeURIComponent(story.symbol)} className="top-story-symbol">{story.symbol}</Link><b>{story.label}</b>{typeof move==="number"&&Number.isFinite(move)&&<em data-tone={move>0?"up":move<0?"down":undefined}>{(move>0?"+":"")+move.toFixed(2)+"% today"}</em>}<span>{story.source} · <time dateTime={story.publishedAt}>{published(story.publishedAt)}</time> · via Alpaca</span></small>
  </>:marketStory?<>
   <p className="top-story-headline"><a href={marketStory.url} target="_blank" rel="noreferrer">{marketStory.headline}</a></p>
   <small className="top-story-meta"><b>{marketStory.older?"Latest available":marketStory.provider==="Alpaca"?"Recent news":"Market news"}</b><span>{marketStory.publisher} · <time dateTime={marketStory.publishedAt}>{published(marketStory.publishedAt)}</time> · via {marketStory.provider??"Finnhub"}</span></small>
  </>:fallback}
 </div>;
}
