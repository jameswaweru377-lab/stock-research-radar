"use client";
import {useEffect,useState} from "react";
import {useRouter} from "next/navigation";
import {MoverLeaderCard,MoverSessionContext} from "./mover-reference-workspace";
import {likelyDataError} from "../lib/market/mover-data-check";
import {marketSessionState} from "../lib/studio/market-session";
import type {MarketMover,MarketMoversResult} from "../lib/market/alpaca-movers";

const visible=(row:MarketMover)=>row.price>=1&&!/\b(warrants?|rights?|units?)\b/i.test(row.name)&&(row.securityType==="common-stock"||!/[.\-](W|WS|R|RT|U)$/.test(row.symbol))&&likelyDataError(row)===null;
/** Session context plus top gainers and losers, same data as the Movers page; follows the extended-hours feed outside regular hours. */
export function StockMoverAside(){
 const router=useRouter();
 const [phase,setPhase]=useState(()=>marketSessionState(new Date()));
 const [result,setResult]=useState<MarketMoversResult|null>(null);
 useEffect(()=>{const id=window.setInterval(()=>setPhase(marketSessionState(new Date())),20_000);return()=>window.clearInterval(id);},[]);
 const extended=phase==="pre-market"||phase==="after-hours"||phase==="overnight";
 useEffect(()=>{
  const c=new AbortController();
  const load=async()=>{try{const r=await fetch("/api/market-movers"+(extended?"?session=extended":""),{cache:"no-store",credentials:"same-origin",signal:c.signal});const d=await r.json() as MarketMoversResult;if(!c.signal.aborted)setResult(d);}catch{/* keep the last list */}};
  void load();const id=window.setInterval(()=>{if(document.visibilityState==="visible")void load();},extended?20_000:10_000);
  return()=>{c.abort();window.clearInterval(id);};
 },[extended]);
 const gainers=(result?.gainers??[]).filter(visible),losers=(result?.losers??[]).filter(visible);
 const go=(symbol:string)=>router.push("/stocks/"+encodeURIComponent(symbol));
 return <aside className="mover-reference-aside" aria-label="Market context and leaders">
  <MoverSessionContext context={result?.marketContext}/>
  <MoverLeaderCard title="Top Gainers" rows={gainers.slice(0,8)} onSelect={go} onViewAll={()=>router.push("/market-movers")}/>
  <MoverLeaderCard title="Top Losers" rows={losers.slice(0,8)} onSelect={go} onViewAll={()=>router.push("/market-movers")}/>
 </aside>;
}
