"use client";
import {useEffect,useSyncExternalStore} from "react";
import {readWatchlist} from "./watchlist-storage";
const listeners=new Set<()=>void>();
let status:"loading"|"ready"|"unavailable"="loading";
let accountId:string|null=null, snapshot="[]", pending:Promise<void>|null=null, last=0;
const emit=()=>listeners.forEach(fn=>fn());
function publish(id:string|null,symbols:string[]){
 status=id?"ready":"unavailable";accountId=id;snapshot=JSON.stringify(symbols);
 if(id)try{localStorage.setItem("radar.watchlist.cache:"+id,snapshot);}catch{}
 emit();
}
async function refresh(force=false){
 if(pending)return pending;
 if(!force&&Date.now()-last<30000)return;
 pending=(async()=>{try{
  const res=await fetch("/api/account?view=watchlist",{cache:"no-store"});
  const data=await res.json();
  if(res.ok&&typeof data.accountId==="string"&&Array.isArray(data.symbols))publish(data.accountId,data.symbols);
  else publish(null,[]);
 }catch{publish(null,[]);}finally{last=Date.now();pending=null;emit();}})();
 return pending;
}
function subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};}
export function useWatchlist(){
 const value=useSyncExternalStore(subscribe,()=>snapshot,()=>"[]");
 useEffect(()=>{void refresh();const focus=()=>{void refresh(true);};window.addEventListener("focus",focus);const interval=window.setInterval(()=>{if(document.visibilityState==="visible")void refresh();},60000);return()=>{window.removeEventListener("focus",focus);clearInterval(interval);};},[]);
 return JSON.parse(value) as string[];
}
async function mutate(body:Record<string,unknown>){
 await refresh(true);if(!accountId)return "Sign in to save your watchlist.";
 try{const res=await fetch("/api/account",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...body,accountId})});const data=await res.json();
 if(!res.ok)return data.error??"Watchlist could not be saved.";
 if(data.accountId!==accountId||!Array.isArray(data.symbols))return "Account changed. Refresh and retry.";
 publish(data.accountId,data.symbols);return "";
 }catch{return "Watchlist could not be saved.";}
}
export async function toggleWatchlist(symbol:string){
 return mutate({action:(JSON.parse(snapshot) as string[]).includes(symbol)?"watchlist-remove":"watchlist-add",symbol});
}
export async function importBrowserWatchlist(){
 const symbols=readWatchlist();
 if(!symbols.length)return "No saved browser symbols.";
 const result=await mutate({action:"watchlist-import",symbols,confirmation:"import-browser-watchlist"});
 if(!result)try{localStorage.removeItem("radar.watchlist.v1");}catch{}
 return result;
}
/** False until the saved list has been asked for once, so an empty list is not claimed too early. */
export function useWatchlistLoaded(){return useWatchlistStatus()!=="loading";}
export function useWatchlistStatus(){return useSyncExternalStore(subscribe,()=>status,()=>"loading" as const);}
export function useWatchlistAccount(){return useSyncExternalStore(subscribe,()=>accountId,()=>null);}
