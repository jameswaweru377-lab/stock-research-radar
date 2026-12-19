"use client";
import {useEffect,useState,type ReactNode} from "react";
import Link from "next/link";
import {useWatchlist} from "../lib/use-watchlist";
import {useSessionQuotes} from "./use-session-quotes";
import type {TopStory,MarketTopStory} from "../lib/studio/top-story";
const ago=(iso:string,now:number)=>{const m=Math.max(0,Math.round((now-Date.parse(iso))/60000));return m<60?m+" min ago":m<1440?Math.round(m/60)+" h ago":"yesterday";};
function useTopStory(){
 const watchlist=useWatchlist(),key=watchlist.join(",");
 const [result,setResult]=useState<{story:TopStory|null;marketStory:MarketTopStory|null}>({story:null,marketStory:null});
 useEffect(()=>{
  const c=new AbortController();
  const run=async()=>{try{const r=await fetch("/api/account/research/top-story",{method:"POST",credentials:"same-origin",cache:"no-store",signal:c.signal,headers:{"Content-Type":"application/json"},body:JSON.stringify({watchlist:watchlist.slice(0,40)})});const d:unknown=r.ok?await r.json():null;if(!c.signal.aborted&&d&&typeof d==="object"&&(d as {status?:string}).status==="ok"){const data=d as {story:TopStory|null;marketStory?:MarketTopStory|null};setResult({story:data.story,marketStory:data.marketStory??null});}else if(!c.signal.aborted)setResult(previous=>previous.marketStory?{story:previous.story,marketStory:null}:previous);}catch{if(!c.signal.aborted)setResult(previous=>previous.marketStory?{story:previous.story,marketStory:null}:previous);}};
  void run();const id=window.setInterval(()=>{if(document.visibilityState==="visible")void run();},10*60_000);
  return()=>{c.abort();window.clearInterval(id);};
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[key]);
 return result;
}
/** The most important company headline, with general market news as a fallback. */
export function TopStoryBody({fallback}:{fallback:ReactNode}){
 const {story,marketStory}=useTopStory(),quote=useSessionQuotes(story?[story.symbol]:[],60_000)[story?.symbol??""];
 const [now]=useState(()=>Date.now());
 const move=quote?.changePercent;
 return <div className="top-story">
  <h2>Top story today</h2>
  {story?<>
   <p className="top-story-headline">{story.url?<a href={story.url} target="_blank" rel="noreferrer">{story.headline}</a>:story.headline}</p>
   <small className="top-story-meta"><Link href={"/stocks/"+encodeURIComponent(story.symbol)} className="top-story-symbol">{story.symbol}</Link><b>{story.label}</b>{typeof move==="number"&&Number.isFinite(move)&&<em data-tone={move>0?"up":move<0?"down":undefined}>{(move>0?"+":"")+move.toFixed(2)+"% today"}</em>}<span>{story.source} · {ago(story.publishedAt,now)}</span></small>
  </>:marketStory?<>
   <p className="top-story-headline"><a href={marketStory.url} target="_blank" rel="noreferrer">{marketStory.headline}</a></p>
   <small className="top-story-meta"><b>Market news</b><span>{marketStory.publisher} · <time dateTime={marketStory.publishedAt} title={marketStory.publishedAt}>{new Date(marketStory.publishedAt).toLocaleString(undefined,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZoneName:"short"})}</time> · via Finnhub</span></small>
  </>:fallback}
 </div>;
}
