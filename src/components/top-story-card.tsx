"use client";
import {useEffect,useState,type ReactNode} from "react";
import Link from "next/link";
import {useWatchlist} from "../lib/use-watchlist";
import {useSessionQuotes} from "./use-session-quotes";
import {loadTopStorySelection,type TopStorySelection} from "../lib/studio/top-story-fallback";
const ago=(iso:string,now:number)=>{const m=Math.max(0,Math.round((now-Date.parse(iso))/60000));return m<60?m+" min ago":m<1440?Math.round(m/60)+" h ago":"yesterday";};
function useTopStory(){
 const watchlist=useWatchlist(),key=watchlist.join(",");
 const [selection,setSelection]=useState<TopStorySelection>({kind:"empty"});
 useEffect(()=>{
  const c=new AbortController();
  const run=async()=>{
   const next=await loadTopStorySelection(watchlist,c.signal);
   if(next&&!c.signal.aborted)setSelection(next);
  };
  void run();const id=window.setInterval(()=>{if(document.visibilityState==="visible")void run();},10*60_000);
  return()=>{c.abort();window.clearInterval(id);};
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[key]);
 return selection;
}
/** The most important company headline of the day. */
export function TopStoryBody({fallback}:{fallback:ReactNode}){
 const selection=useTopStory(),story=selection.kind==="primary"?selection.story:null,quote=useSessionQuotes(story?[story.symbol]:[],60_000)[story?.symbol??""];
 const [now]=useState(()=>Date.now());
 const move=quote?.changePercent;
 return <div className="top-story">
  <h2>Top story today</h2>
  {story?<>
   <p className="top-story-headline">{story.url?<a href={story.url} target="_blank" rel="noreferrer">{story.headline}</a>:story.headline}</p>
   <small className="top-story-meta"><Link href={"/stocks/"+encodeURIComponent(story.symbol)} className="top-story-symbol">{story.symbol}</Link><b>{story.label}</b>{typeof move==="number"&&Number.isFinite(move)&&<em data-tone={move>0?"up":move<0?"down":undefined}>{(move>0?"+":"")+move.toFixed(2)+"% today"}</em>}<span>{story.source} · {ago(story.publishedAt,now)}</span></small>
  </>:selection.kind==="motley-fool"?<>
   <p className="top-story-headline"><a href={selection.article.url} target="_blank" rel="noreferrer">{selection.article.headline}</a></p>
   <small className="top-story-meta"><span>The Motley Fool · <time dateTime={selection.article.publishedAt}>{new Date(selection.article.publishedAt).toLocaleString("en-GB",{timeZone:"Africa/Nairobi",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"})} EAT</time></span></small>
  </>:fallback}
 </div>;
}
