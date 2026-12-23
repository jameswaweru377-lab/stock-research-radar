"use client";
import {useEffect,useSyncExternalStore} from "react";
import {readWatchlist} from "./watchlist-storage";
import {chooseWatchlistCategory,type WatchlistCategory} from "./watchlist-choice";
const listeners=new Set<()=>void>();
let status:"loading"|"ready"|"unavailable"="loading";
let accountId:string|null=null, snapshot="[]", volatileSnapshot="[]", pending:Promise<void>|null=null, last=0;
const emit=()=>listeners.forEach(fn=>fn());
function publish(id:string|null,symbols:string[],volatileSymbols:string[]=[]){
 status=id?"ready":"unavailable";accountId=id;snapshot=JSON.stringify(symbols);volatileSnapshot=JSON.stringify(volatileSymbols);
 if(id)try{localStorage.setItem("radar.watchlist.cache:"+id,snapshot);}catch{}
 emit();
}
function validCategories(data:unknown):data is {accountId:string;symbols:string[];volatileSymbols:string[]}{
 if(!data||typeof data!=="object")return false;
 const d=data as {accountId?:unknown;symbols?:unknown;volatileSymbols?:unknown};
 if(typeof d.accountId!=="string"||!Array.isArray(d.symbols)||!Array.isArray(d.volatileSymbols)||d.symbols.length>200)return false;
 const symbols=new Set(d.symbols);
 return symbols.size===d.symbols.length&&d.symbols.every(s=>typeof s==="string")&&new Set(d.volatileSymbols).size===d.volatileSymbols.length&&d.volatileSymbols.every(s=>typeof s==="string"&&symbols.has(s));
}
async function refresh(force=false){
 if(pending)return pending;
 if(!force&&Date.now()-last<30000)return;
 pending=(async()=>{try{
  const res=await fetch("/api/account?view=watchlist",{cache:"no-store"});
  const data=await res.json();
  if(res.ok&&validCategories(data))publish(data.accountId,data.symbols,data.volatileSymbols);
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
async function mutate(body:Record<string,unknown>,expectedAccount?:string){
 await refresh(true);if(!accountId)return "Sign in to save your watchlist.";
 if(expectedAccount&&accountId!==expectedAccount)return "Account changed. Refresh and retry.";
 const id=accountId;
 try{const res=await fetch("/api/account",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...body,accountId:id})});const data=await res.json();
 if(!res.ok)return data.error??"Watchlist could not be saved.";
 if(!validCategories(data)||data.accountId!==id||accountId!==id)return "Account changed. Refresh and retry.";
 publish(data.accountId,data.symbols,data.volatileSymbols);return "";
 }catch{return "Watchlist could not be saved.";}
}
/** Category choice is explicit; cancellation never sends a mutation. Existing symbols can be moved or removed. */
export async function toggleWatchlist(symbol:string):Promise<string|null>{
 if(status!=="ready")await refresh(true);
 if(!accountId)return "Sign in to save your watchlist.";
 const id=accountId;
 const current:WatchlistCategory|null=(JSON.parse(snapshot) as string[]).includes(symbol)?((JSON.parse(volatileSnapshot) as string[]).includes(symbol)?"volatile":"normal"):null;
 const choice=await chooseWatchlistCategory(symbol,current);
 if(choice===null)return null;
 return mutate(choice==="remove"?{action:"watchlist-remove",symbol}:{action:"watchlist-set-category",symbol,category:choice},id);
}
export function useVolatileWatchlist(){
 const value=useSyncExternalStore(subscribe,()=>volatileSnapshot,()=>"[]");
 return JSON.parse(value) as string[];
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
