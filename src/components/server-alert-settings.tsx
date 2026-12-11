"use client";
import {useEffect,useState} from "react";
import type {Settings} from "@/lib/alerts/engine";
const endpoint="/api/account/notifications/settings";
export function ServerAlertSettings(){
 const [s,set]=useState<Settings|null>(null),[status,message]=useState("Loading…");
 useEffect(()=>{fetch(endpoint,{cache:"no-store"}).then(async r=>{if(!r.ok)throw Error();set(await r.json());message("")}).catch(()=>message("Settings unavailable"))},[]);
 async function save(){message("Saving…");try{const r=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(s)});if(!r.ok)throw Error();set(await r.json());message("Saved")}catch{message("Could not save settings")}}
 return <section className="panel terminal-content-card p-4"><h2>Background alerts</h2>{s&&<>
 {([["watchlist","Watchlist moves"],["runners","Runners"],["momentum","Momentum Radar signals"],["events","Events"],["digests","Morning/evening summary"],["telegram","Telegram"],["phonePush","Phone push"]] as const).map(([k,label])=><label className="block" key={k}><input type="checkbox" checked={s[k]} onChange={e=>set({...s,[k]:e.target.checked})}/> {label}</label>)}
 {([["watchlistPct","Watchlist %",1,100],["runnerPct","Runner %",1,100],["minDollarVolume","Minimum dollar volume",1000000,1e12],["dailyLimit","Daily push limit",0,15]] as const).map(([k,label,min,max])=><label className="block" key={k}>{label} <input className="control" type="number" min={min} max={max} value={s[k]} onChange={e=>set({...s,[k]:Number(e.target.value)})}/></label>)}
 {(["quietStart","quietEnd"] as const).map(k=><label className="block" key={k}>{k==="quietStart"?"Quiet hours start (EAT)":"Quiet hours end (EAT)"} <input className="control" type="time" value={s[k]} onChange={e=>set({...s,[k]:e.target.value})}/></label>)}
 <p>In-app: always on</p><p><input type="checkbox" disabled/> Risk warnings (coming after testing)</p><button className="control" onClick={save}>Save settings</button>
 </>}<p role="status">{status}</p></section>
}
