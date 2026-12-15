"use client";
import {useState} from "react";
type Evidence={id:string;kind:string;text:string};
type Answer={status:string;answer:string;by:"rules"|"luna"|"saved"|"fallback";evidence:Evidence[];note?:string};
const byLabel:Record<Answer["by"],string>={rules:"Checked by the site's rules, no AI used",luna:"Written by Luna (AI) from the evidence below, then checked by the site",saved:"Saved answer for the same evidence",fallback:"Luna's answer was not used"};
/** "Why is it moving?": collects evidence on the server; the answer must cite it or it is refused. */
export function WhyMovingCard({symbol}:{symbol:string}){
 const [state,setState]=useState<{symbol:string;answer:Answer|null;error:boolean}|null>(null);
 const [busy,setBusy]=useState(false);
 async function ask(){
  setBusy(true);
  try{
   const r=await fetch("/api/account/research/why-moving",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({symbol})});
   const data:unknown=r.ok?await r.json():null;
   setState({symbol,answer:data&&typeof data==="object"&&typeof (data as Answer).answer==="string"?data as Answer:null,error:!data});
  }catch{setState({symbol,answer:null,error:true});}
  finally{setBusy(false);}
 }
 const mine=state?.symbol===symbol?state:null;
 const lines=mine?.answer?.answer.split("\n")??[];
 return <section className="panel mover-why" aria-label="Why is it moving">
  <div className="mover-why-bar"><strong>Why is {symbol} moving?</strong><span className="muted">Uses only checked evidence. No guessing.</span><button type="button" onClick={()=>void ask()} disabled={busy}>{busy?"Checking…":mine?"Check again":"Check"}</button></div>
  {mine?.error&&<p className="muted" role="status">Could not run the check right now.</p>}
  {mine?.answer&&<div className="mover-why-answer">
   {lines.map(l=>{const [head,...rest]=l.split(": ");return <p key={l}><b>{head}:</b> {rest.join(": ")}</p>;})}
   <small className="muted">{byLabel[mine.answer.by]}{mine.answer.note?" · "+mine.answer.note:""}</small>
   <details><summary>Evidence checked</summary><ul>{mine.answer.evidence.map(e=><li key={e.id}><b>{e.id}</b> {e.text}</li>)}</ul></details>
  </div>}
 </section>;
}
