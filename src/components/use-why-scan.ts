"use client";
import {sharedFetch} from "../lib/shared-fetch";
import {useEffect,useState} from "react";
export type WhyTag={symbol:string;kind:"sec"|"news"|"none"|"unknown";label:string;detail:string;at:string|null};
/** Most big companies have some headline every day, so news alone is shown but does not push a stock to the top. */
export const newsLine = (tag: WhyTag | undefined) => tag?.kind === "news" ? tag.detail.replace(/ \([^()]*UTC\).*$/, "") : null;
/** Rules-only tags for the stocks on screen plus watchlist, big names and Ranked top. Refreshed every 15 minutes. */
export function useWhyScan(shown:readonly string[],watchlist:readonly string[]){
 const [tags,setTags]=useState<Record<string,WhyTag>>({});
 const key=shown.slice(0,50).join(",")+"|"+watchlist.join(",");
 useEffect(()=>{
  const c=new AbortController();let timer=0;
  async function run(){
   if(document.visibilityState!=="visible")return;
   try{
    const r=await sharedFetch("/api/account/research/why-scan",{method:"POST",credentials:"same-origin",cache:"no-store",signal:c.signal,headers:{"Content-Type":"application/json"},body:JSON.stringify({shown:shown.slice(0,50),watchlist:watchlist.slice(0,30)})});
    const d:unknown=r.ok?await r.json():null;
    if(!c.signal.aborted&&d&&typeof d==="object"&&(d as {status?:string}).status==="ok")setTags(old=>({...old,...(d as {tags:Record<string,WhyTag>}).tags}));
   }catch{/* tags simply stay as they were */}
  }
  const start=window.setTimeout(()=>{void run();timer=window.setInterval(()=>void run(),15*60_000);},shown.length?400:2000);
  return()=>{c.abort();window.clearTimeout(start);window.clearInterval(timer);};
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[key]);
 return tags;
}
