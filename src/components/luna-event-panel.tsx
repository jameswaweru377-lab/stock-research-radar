"use client";
import {useEffect,useState} from 'react';
import type {LunaReport} from '../lib/studio/luna';
type Reading={status:string;dayUsed?:number|null;monthUsed?:number|null;reports?:LunaReport[]};
export function LunaEventPanel({checkedAt,active}:{checkedAt:number|null;active:boolean}){
 const [reading,setReading]=useState<Reading>({status:'waiting'});
 useEffect(()=>{
  if(!active||checkedAt===null||document.visibilityState!=='visible')return;
  const controller=new AbortController();
  fetch('/api/account/research/luna',{method:'POST',credentials:'same-origin',cache:'no-store',signal:controller.signal}).then(async r=>{if(r.ok)setReading(await r.json());else setReading({status:'unavailable'})}).catch(()=>{if(!controller.signal.aborted)setReading({status:'unavailable'})});
  return ()=>controller.abort();
 },[active,checkedAt]);
 return <section className="panel space-y-3 p-4" aria-label="Optional AI research contributor">
 <div className="flex flex-wrap justify-between gap-2"><h2 className="font-semibold">GPT-6 Luna · Research contributor</h2><span className="badge">{reading.status==='disabled'?'Disabled':reading.status==='waiting'?'Waiting':reading.status==='unavailable'?'Unavailable':'Optional AI'}</span></div>
 <p className="muted text-sm">Interprets selected publisher reports, not verified events or price predictions. No private portfolio information is sent. Research scores and monitoring remain independent.</p>
 {reading.dayUsed!=null&&<p className="text-sm">Daily attempts: {reading.dayUsed}/20 · Monthly: {reading.monthUsed}/600 · UTC reset</p>}
 {reading.reports?.length?<ul className="space-y-3">{reading.reports.map(r=><li key={r.key} className="rounded-xl border border-[var(--line)] p-3 space-y-1"><p className="muted text-xs">{r.symbols.join(', ')} · {new Date(r.publishedAt).toLocaleString('en-KE',{timeZone:'Africa/Nairobi'})} EAT</p><h3 className="font-semibold">{r.headline}</h3><p><strong>Possible impact:</strong> {r.impact}</p><p><strong>Risk:</strong> {r.risk}</p><p><strong>Verify:</strong> {r.question}</p></li>)}</ul>:<p className="muted text-sm">No AI draft available.</p>}
 </section>;
}
