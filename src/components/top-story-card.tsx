"use client";
import {useEffect,useState,type ReactNode} from "react";
import Link from "next/link";
import {useWatchlist} from "../lib/use-watchlist";
import {useSessionQuotes} from "./use-session-quotes";
import type {TopStory} from "../lib/studio/top-story";
const ago=(iso:string,now:number)=>{const m=Math.max(0,Math.round((now-Date.parse(iso))/60000));return m<60?m+" min ago":m<1440?Math.round(m/60)+" h ago":"yesterday";};
function useTopStory(){
 const watchlist=useWatchlist(),key=watchlist.join(",");
 const [story,setStory]=useState<TopStory|null>(null);
 useEffect(()=>{
  const c=new AbortController();
  const run=async()=>{try{const r=await fetch("/api/account/research/top-story",{method:"POST",credentials:"same-origin",cache:"no-store",signal:c.signal,headers:{"Content-Type":"application/json"},body:JSON.stringify({watchlist:watchlist.slice(0,40)})});const d:unknown=r.ok?await r.json():null;if(!c.signal.aborted&&d&&typeof d==="object"&&(d as {status?:string}).status==="ok")setStory((d as {story:TopStory|null}).story);}catch{/* keep what is shown */}};
  void run();const id=window.setInterval(()=>{if(document.visibilityState==="visible")void run();},10*60_000);
  return()=>{c.abort();window.clearInterval(id);};
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[key]);
 return story;
}
/** The Overview status card: the most important company headline of the day, or the plain market status when there is none. */
export function TopStoryBody({badge,open,hours,fallback}:{badge:string;open:boolean;hours:string;fallback:ReactNode}){
 const story=useTopStory(),quote=useSessionQuotes(story?[story.symbol]:[],60_000)[story?.symbol??""];
 const [now]=useState(()=>Date.now());
 const move=quote?.changePercent;
 return <div className="top-story">
  <h2>{story?"Top story today":"U.S. Market Status"} <span data-open={open} title={"Typical regular session: "+hours}>{badge}</span></h2>
  {story?<>
   <p className="top-story-headline">{story.url?<a href={story.url} target="_blank" rel="noreferrer">{story.headline}</a>:story.headline}</p>
   <small className="top-story-meta"><Link href={"/stocks/"+encodeURIComponent(story.symbol)} className="top-story-symbol">{story.symbol}</Link><b>{story.label}</b>{typeof move==="number"&&Number.isFinite(move)&&<em data-tone={move>0?"up":move<0?"down":undefined}>{(move>0?"+":"")+move.toFixed(2)+"% today"}</em>}<span>{story.source} · {ago(story.publishedAt,now)}</span></small>
  </>:fallback}
 </div>;
}
