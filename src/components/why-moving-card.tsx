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
 const mine=state?.symbol===symbol?state:null,answer=mine?.answer??null;
 const time=mine?new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",hour:"2-digit",minute:"2-digit"}).format(mine.at)+" EAT":null;
 return <section className="panel mover-why why2" aria-label="Why is it moving">
  <div className="why2-head">
   <span className="why2-icon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg></span>
   <div className="why2-title"><h2>Why is {symbol} moving?</h2><span>Built only from evidence we could check. No guessing.</span></div>
   <div className="why2-action"><button type="button" onClick={()=>void ask()} disabled={busy}>{busy?"Checking…":mine?"Check again":"Check"}</button>{time&&<small>Checked {time}</small>}</div>
  </div>
  {mine?.error&&<p className="why2-error" role="status">Could not run the check right now.</p>}
  {answer&&<WhyMovingContent answer={answer}/>}
 </section>;
}
function readingValue(item:ReturnType<typeof whyView>["technical"][number]){
 if(item.value===null||!Number.isFinite(item.value))return "Unavailable";
 const value=item.value.toFixed(2);
 return item.unit==="USD"?(item.value<0?"−$"+Math.abs(item.value).toFixed(2):"$"+value):item.unit==="%"?value+"%":item.unit==="ratio"?value+"×":value;
}
/** Display-only layout: market and move percentages are sourced from the measured evidence. */
export function WhyMovingContent({answer}:{answer:Answer}){
 const view=whyView(answer.answer,answer.evidence);
 const techEvidence=answer.evidence.find(e=>e.kind==="technical");
 const raw=answer.evidence;
 return <>
   <div className="why2-panels">
    <div className="why2-panel why2-move" data-direction={view.move.direction}><h3>The move</h3><strong className="why2-move-value">{view.move.change??view.move.tag}</strong><p>{view.move.body}</p></div>
    <div className="why2-panel why2-reason" data-tone={view.reason.tone}><h3>The reason</h3><strong className="why2-reason-value">{view.reason.tag}</strong><p>{view.reason.body}</p></div>
    <div className="why2-panel why2-market" data-measured={view.market.rows.length>0}><h3>The market</h3>{view.market.rows.length>0?<dl className="why2-market-rows">{view.market.rows.map((row,i)=><div key={row.name+":"+i}><dt>{row.name}</dt><dd data-direction={row.direction}>{row.change}</dd></div>)}</dl>:<strong className="why2-reason-value">{view.market.tag}</strong>}<p>{view.market.body}</p></div>
   </div>
   {view.technical.length>0&&<section className="why2-block why2-technical" aria-label="Technical analysis"><div className="why2-block-head"><h3>Technical context</h3><small>Completed daily bars · {techEvidence?.text.match(/through (\d{4}-\d{2}-\d{2})/)?.[1]??"date unavailable"}</small></div>
    <div className="why2-tech-groups">{view.technicalGroups.map(group=><section className="why2-tech-group" key={group.label} aria-label={group.label}><h4>{group.label}</h4><div className="why2-tech-readings">{group.items.map(item=><div className="why2-reading" key={item.id}><span className="why2-reading-name">{item.name}</span><strong>{readingValue(item)}</strong><span className="why2-reading-tag" data-tone={item.tag.tone} data-context={item.tag.label==="Volatility"?"volatility":item.tag.label==="Strong trend"||item.tag.label==="Weak trend"?"trend":undefined}>{item.tag.label}</span><small>{item.interpretation}</small></div>)}</div></section>)}</div>
    <p className="why2-technical-source">{techEvidence?.source??""}. Bullish and bearish describe individual readings, not a forecast or a reason to trade. These readings do not explain what caused the move.</p>
   </section>}
   {view.flag&&<p className="why2-flag" role="status">{view.flag}</p>}
   <section className="why2-block" aria-label="What we looked at"><h3>What we looked at</h3>
    <div className="why2-chips">{view.coverage.map(c=><span key={c.label} className="why2-chip" data-state={c.state}><Mark state={c.state}/>{c.label}</span>)}</div></section>
   <section className="why2-evidence" aria-label="Evidence checked">
    <div className="why2-evidence-heading"><h3>Evidence checked</h3><span>· {answer.evidence.length} items</span></div>
    {view.timeline.length>0&&<ol className="why2-timeline">{view.timeline.map(t=><li key={t.id} data-dim={t.dim||undefined}>
     <span className="why2-time">{t.time}</span><i data-live={t.live||undefined} aria-hidden="true"/>
     <div><b>{t.url?<a href={t.url} target="_blank" rel="noreferrer">{t.title}</a>:t.title}</b>{t.source&&<small>{t.source}</small>}</div><span className="why2-when">{t.chip}</span></li>)}</ol>}
    <details className="why2-evidence-details"><summary>View all checked evidence <span aria-hidden="true">⌄</span></summary>
     <ul className="why2-raw">{raw.map(e=><li key={e.id}><b>{e.id}</b> {e.text}</li>)}</ul>
    </details>
   </section>
   <div className="why2-foot"><span>{byLabel[answer.by]}{answer.note?" "+answer.note:""}</span><span>Not advice or a prediction</span></div>
 </>;
}
