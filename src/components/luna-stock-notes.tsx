"use client";
import {useEffect,useState} from 'react';
import {lunaNotesFor,type LunaStockNote} from '../lib/studio/luna-symbol';

type State={status:'loading'|'ready'|'disabled'|'unavailable';notes:LunaStockNote[]};
const when=(value:string)=>new Date(value).toLocaleString('en-KE',{timeZone:'Africa/Nairobi',dateStyle:'medium',timeStyle:'short'})+' EAT';

export function LunaStockNotesView({symbol,state}:{symbol:string;state:State}){
 if(state.status==='loading'||state.status==='disabled')return null;
 return <section className="radar-overview-section" id="ai-review" aria-label={'AI review of '+symbol}>
  <h2>AI review</h2>
  <p className="muted">Drafts from GPT-6 Luna, the site&apos;s AI research contributor. They explain possible impact, risks and what to check; they are not verified facts, price targets or advice, and they never change scores.</p>
  {state.status==='unavailable'?<p className="muted">AI reviews could not be loaded just now.</p>:!state.notes.length?<p className="muted">Luna has not reviewed {symbol} recently. Reviews cover material news and the daily top 15 shortlist.</p>:
  <ul className="space-y-3">{state.notes.map(n=><li key={n.key} className="rounded-xl border border-[var(--line)] p-3 space-y-1">
   <p className="muted text-xs">{n.kind==='verification'?'Shortlist evidence review':'News review'} · reviewed {when(n.generatedAt)}{n.kind==='news'?' · reported '+when(n.publishedAt):''}</p>
   {n.kind==='news'&&n.headline&&<h3 className="font-semibold">{n.headline}</h3>}
   <dl className="space-y-1 text-sm">
    {n.impact&&<div><dt className="font-semibold">Possible impact</dt><dd>{n.impact}</dd></div>}
    {n.risk&&<div><dt className="font-semibold">Risk</dt><dd>{n.risk}</dd></div>}
    {n.question&&<div><dt className="font-semibold">Question to check</dt><dd>{n.question}</dd></div>}
   </dl>
   {n.source&&<p className="muted text-xs">Evidence source: {n.source}</p>}
  </li>)}</ul>}
 </section>;
}

/** Reads saved Luna reviews only; it never asks the model for a new one. */
export function LunaStockNotes({symbol}:{symbol:string}){
 const [state,setState]=useState<State>({status:'loading',notes:[]});
 useEffect(()=>{
  const controller=new AbortController();
  fetch('/api/account/research/luna',{cache:'no-store',credentials:'same-origin',signal:controller.signal})
   .then(async r=>{
    if(!r.ok){setState({status:r.status===401||r.status===403?'disabled':'unavailable',notes:[]});return;}
    const data=await r.json() as {status?:string;reports?:unknown};
    if(data.status==='disabled')setState({status:'disabled',notes:[]});
    else if(data.status!=='ready')setState({status:'unavailable',notes:[]});
    else setState({status:'ready',notes:lunaNotesFor(data.reports,symbol)});
   })
   .catch(()=>{if(!controller.signal.aborted)setState({status:'unavailable',notes:[]})});
  return ()=>controller.abort();
 },[symbol]);
 return <LunaStockNotesView symbol={symbol} state={state}/>;
}
