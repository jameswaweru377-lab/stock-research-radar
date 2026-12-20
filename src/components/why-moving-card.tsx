"use client";
import {useState} from "react";
import {whyView,type WhyEvidence} from "../lib/studio/why-view";
type Answer={status:string;answer:string;by:"rules"|"luna"|"saved"|"fallback";evidence:WhyEvidence[];note?:string};
const byLabel:Record<Answer["by"],string>={rules:"Checked by the site's rules only. No AI was used.",luna:"Written by Luna (AI) from the evidence below, then checked by the site.",saved:"Saved answer for the same evidence.",fallback:"Luna's answer was not used. Checked by the site's rules only."};
const Mark=({state}:{state:"ok"|"fail"|"skip"})=><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{state==="ok"?<path d="m5 12 5 5 9-10"/>:state==="fail"?<path d="M6 6l12 12M18 6 6 18"/>:<circle cx="12" cy="12" r="8" strokeWidth="2.2"/>}</svg>;
/** "Why is it moving?": collects evidence on the server; the answer must cite it or it is refused. */
export function WhyMovingCard({symbol}:{symbol:string}){
 const [state,setState]=useState<{symbol:string;answer:Answer|null;error:boolean;at:Date}|null>(null);
 const [busy,setBusy]=useState(false);
 async function ask(){
  setBusy(true);
  try{
   const r=await fetch("/api/account/research/why-moving",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({symbol})});
   const data:unknown=r.ok?await r.json():null;
   setState({symbol,answer:data&&typeof data==="object"&&typeof (data as Answer).answer==="string"?data as Answer:null,error:!data,at:new Date()});
  }catch{setState({symbol,answer:null,error:true,at:new Date()});}
  finally{setBusy(false);}
 }
 const mine=state?.symbol===symbol?state:null,answer=mine?.answer??null,view=answer?whyView(answer.answer,answer.evidence):null;
 const time=mine?new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",hour:"2-digit",minute:"2-digit"}).format(mine.at)+" EAT":null;
 return <section className="panel mover-why why2" aria-label="Why is it moving">
  <div className="why2-head">
   <span className="why2-icon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg></span>
   <div className="why2-title"><strong>Why is {symbol} moving?</strong><span>Built only from evidence we could check. No guessing.</span></div>
   <div className="why2-action"><button type="button" onClick={()=>void ask()} disabled={busy}>{busy?"Checking…":mine?"Check again":"Check"}</button>{time&&<small>Checked {time}</small>}</div>
  </div>
  {mine?.error&&<p className="why2-error" role="status">Could not run the check right now.</p>}
  {answer&&view&&<>
   <div className="why2-panels">
    <div className="why2-panel"><span className="why2-label">The move</span><span className="why2-tag" data-tone={view.move.tone}>{view.move.tag}</span><p>{view.move.body}</p></div>
    <div className="why2-panel" data-tone={view.reason.tone}><span className="why2-label">The reason</span><span className="why2-tag" data-tone={view.reason.tone}>{view.reason.tag}</span><p>{view.reason.body}</p></div>
    <div className="why2-panel"><span className="why2-label">The market</span><span className="why2-tag" data-tone="neutral">{view.market.tag}</span><p>{view.market.body}</p></div>
   </div>
   {view.technical.length>0&&<section className="why2-block why2-technical" aria-label="Technical analysis"><div className="why2-block-head flex flex-wrap items-baseline gap-x-2 gap-y-1"><span className="why2-label">Technical context</span><small>Completed daily bars · {answer.evidence.find(e=>e.kind==="technical")?.text.match(/through (\d{4}-\d{2}-\d{2})/)?.[1]??"date unavailable"}</small></div><div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">{view.technical.map(item=><div className="flex min-w-0 flex-col gap-1 rounded-lg p-3" style={{background:"var(--surface)"}} key={item.id}><span className="muted text-xs">{item.name}</span><strong className="text-sm tabular-nums">{item.value===null?"Unavailable":item.unit==="USD"?"$"+item.value.toFixed(2):item.unit==="%"?item.value.toFixed(2)+"%":item.unit==="ratio"?item.value.toFixed(2)+"x":item.value.toFixed(2)}</strong><span className="self-start rounded-full px-2 py-0.5 text-xs font-semibold" style={{color:item.tag.tone==="bullish"?"var(--green)":item.tag.tone==="bearish"?"var(--red)":"var(--sub)",background:item.tag.tone==="bullish"?"color-mix(in srgb, var(--green) 12%, transparent)":item.tag.tone==="bearish"?"color-mix(in srgb, var(--red) 12%, transparent)":"color-mix(in srgb, var(--sub) 12%, transparent)"}}>{item.tag.label}</span><small className="muted text-xs">{item.interpretation}</small></div>)}</div><p className="why2-technical-source">{answer.evidence.find(e=>e.kind==="technical")?.source??""}. Bullish and bearish describe individual readings, not a forecast or a reason to trade. These readings do not explain what caused the move.</p></section>}
   {view.flag&&<p className="why2-flag" role="status">{view.flag}</p>}
   <div className="why2-block"><span className="why2-label">What we looked at</span>
    <div className="why2-chips">{view.coverage.map(c=><span key={c.label} className="why2-chip" data-state={c.state}><Mark state={c.state}/>{c.label}</span>)}</div></div>
   <details className="why2-evidence" open={view.timeline.length>0}>
    <summary><strong>Evidence checked</strong><span>· {answer.evidence.length} items</span></summary>
    {view.timeline.length>0&&<ol className="why2-timeline">{view.timeline.map(t=><li key={t.id} data-dim={t.dim||undefined}>
     <span className="why2-time">{t.time}</span><i data-live={t.live||undefined} aria-hidden="true"/>
     <div><b>{t.url?<a href={t.url} target="_blank" rel="noreferrer">{t.title}</a>:t.title}</b>{t.source&&<small>{t.source}</small>}</div><span className="why2-when">{t.chip}</span></li>)}</ol>}
    <ul className="why2-raw">{answer.evidence.filter(e=>e.kind!=="technical"&&!view.timeline.some(t=>t.id===e.id)).map(e=><li key={e.id}><b>{e.id}</b> {e.text}</li>)}</ul>
   </details>
   <div className="why2-foot"><span>{byLabel[answer.by]}{answer.note?" "+answer.note:""}</span><span>Not advice or a prediction</span></div>
  </>}
 </section>;
}

