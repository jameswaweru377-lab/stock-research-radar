"use client";
import {useEffect,useState} from "react";
import type {Settings} from "@/lib/alerts/engine";
import {MAX_LEVELS,type PriceLevel} from "@/lib/alerts/levels";
const endpoint="/api/account/notifications/settings";
function PriceLevels({levels,onChange}:{levels:PriceLevel[];onChange:(next:PriceLevel[])=>void}){
 const [symbol,setSymbol]=useState(""),[price,setPrice]=useState(""),[direction,setDirection]=useState<PriceLevel["direction"]>("above"),[error,setError]=useState("");
 function add(){
  const ticker=symbol.trim().toUpperCase(),value=Number(price);
  if(!/^[A-Z][A-Z0-9.-]{0,9}$/.test(ticker)){setError("Enter a ticker such as AAPL.");return;}
  if(!Number.isFinite(value)||value<=0||value>1e6){setError("Enter a price above zero.");return;}
  if(levels.length>=MAX_LEVELS){setError("Up to "+MAX_LEVELS+" levels. Remove one first.");return;}
  onChange([...levels,{symbol:ticker,price:value,direction}]);setSymbol("");setPrice("");setError("");
 }
 return <fieldset className="space-y-2 pt-2"><legend className="font-semibold">Price levels</legend>
  <p className="muted text-sm">Get one alert when a stock trades at or beyond a price you pick, from the 15-minute delayed feed in any session. Each level fires once, then shows as reached. Press Save settings after changes.</p>
  {levels.length>0?<ul className="space-y-1">{levels.map((l,i)=><li key={l.symbol+l.direction+l.price+i} className="flex flex-wrap items-center gap-2">
   <span><strong>{l.symbol}</strong> {l.direction==="above"?"at or above":"at or below"} ${l.price}</span>
   <span className="muted text-sm">{l.hit?"Reached "+l.hit:"Waiting"}</span>
   {l.hit&&<button type="button" className="control" onClick={()=>onChange(levels.map((x,j)=>j===i?{symbol:x.symbol,price:x.price,direction:x.direction}:x))}>Set again</button>}
   <button type="button" className="control" onClick={()=>onChange(levels.filter((_,j)=>j!==i))} aria-label={"Remove "+l.symbol+" level "+l.price}>Remove</button>
  </li>)}</ul>:<p className="muted text-sm">No levels yet.</p>}
  <div className="flex flex-wrap items-end gap-2">
   <label className="block">Ticker <input className="control" value={symbol} maxLength={10} autoCapitalize="characters" onChange={e=>setSymbol(e.target.value)}/></label>
   <label className="block">When price is <select className="control" value={direction} onChange={e=>setDirection(e.target.value==="below"?"below":"above")}><option value="above">at or above</option><option value="below">at or below</option></select></label>
   <label className="block">Price (USD) <input className="control" type="number" inputMode="decimal" min="0" step="any" value={price} onChange={e=>setPrice(e.target.value)}/></label>
   <button type="button" className="control" onClick={add}>Add level</button>
  </div>
  {error&&<p role="alert" className="text-sm">{error}</p>}
 </fieldset>;
}
export function ServerAlertSettings(){
 const [s,set]=useState<Settings|null>(null),[status,message]=useState("Loading…");
 useEffect(()=>{fetch(endpoint,{cache:"no-store"}).then(async r=>{if(!r.ok)throw Error();set(await r.json());message("")}).catch(()=>message("Settings unavailable"))},[]);
 async function save(){message("Saving…");try{const r=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(s)});if(!r.ok)throw Error();set(await r.json());message("Saved")}catch{message("Could not save settings")}}
 return <section className="panel terminal-content-card p-4"><h2>Background alerts</h2>{s&&<>
 {([["watchlist","Watchlist moves"],["runners","Runners"],["momentum","Momentum Radar signals"],["phase","Watchlist lifecycle phase changes"],["events","Events"],["digests","Morning/evening summary"],["telegram","Telegram"],["phonePush","Phone push"]] as const).map(([k,label])=><label className="block" key={k}><input type="checkbox" checked={s[k]} onChange={e=>set({...s,[k]:e.target.checked})}/> {label}</label>)}
 {([["watchlistPct","Watchlist %",1,100],["runnerPct","Runner %",1,100],["minDollarVolume","Minimum dollar volume",1000000,1e12],["dailyLimit","Daily push limit",0,15]] as const).map(([k,label,min,max])=><label className="block" key={k}>{label} <input className="control" type="number" min={min} max={max} value={s[k]} onChange={e=>set({...s,[k]:Number(e.target.value)})}/></label>)}
 {(["quietStart","quietEnd"] as const).map(k=><label className="block" key={k}>{k==="quietStart"?"Quiet hours start (EAT)":"Quiet hours end (EAT)"} <input className="control" type="time" value={s[k]} onChange={e=>set({...s,[k]:e.target.value})}/></label>)}
 <PriceLevels levels={s.levels??[]} onChange={levels=>set({...s,levels})}/>
 <p>In-app: always on</p><p><input type="checkbox" disabled/> Risk warnings (coming after testing)</p><button className="control" onClick={save}>Save settings</button>
 </>}<p role="status">{status}</p></section>
}
