"use client";

import { useState } from "react";
import type { ScoreValidationResult } from "../lib/studio/score-validation";

type ArchiveStatus="unchecked"|"empty"|"stored"|"unavailable";
const object=(v:unknown):v is Record<string,unknown>=>typeof v==="object"&&v!==null&&!Array.isArray(v);
const count=(v:unknown):v is number=>typeof v==="number"&&Number.isInteger(v)&&v>=0&&v<=4096;
const timestamp=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(v)&&Number.isFinite(Date.parse(v));
function validAggregate(v:Record<string,unknown>) {
  if(!count(v.count)||!count(v.positiveExcessCount)||v.positiveExcessCount>v.count)return false;
  return ["meanReturn","meanBenchmarkReturn","meanExcessReturn"].every(k=>v.count===0?v[k]===null:typeof v[k]==="number"&&Number.isFinite(v[k])&&Math.abs(v[k] as number)<=1.1e6);
}

/** A malformed summary cannot become visible performance evidence. */
export function isScoreValidationSummary(v:unknown):v is ScoreValidationResult {
  if(!object(v)||v.version!==1||v.rubric!=="five-factor-v1"||v.compositeValidated!==false||v.liveExecution!==false||
      !["pending","descriptive-only","unavailable"].includes(String(v.status))||
      !["available","unavailable"].includes(String(v.priceEvidence))||
      !count(v.archiveCount)||v.archiveCount>128||!count(v.invalidArchives)||v.invalidArchives>128||
      !count(v.scoredObservations)||!count(v.unscoredObservations)||v.scoredObservations+v.unscoredObservations>v.archiveCount*32||
      (v.archiveCount===0?(v.firstCapturedAt!==null||v.lastCapturedAt!==null):(!timestamp(v.firstCapturedAt)||!timestamp(v.lastCapturedAt)||Date.parse(v.firstCapturedAt)>Date.parse(v.lastCapturedAt)))||
      !Array.isArray(v.horizons)||v.horizons.length!==2)return false;
  const total=v.scoredObservations;
  return v.horizons.every((h,i)=>{
    if(!object(h)||h.sessions!==[5,20][i]||!validAggregate(h)||!count(h.matured)||h.matured!==h.count||!count(h.pending)||!count(h.unavailable)||
      h.matured+h.pending+h.unavailable!==total||!count(h.distinctCaptureSessions)||h.distinctCaptureSessions>(v.archiveCount as number)||!count(h.distinctSymbols)||
      !["insufficient","descriptive-threshold-met"].includes(String(h.sampleStatus))||!Array.isArray(h.bands)||h.bands.length!==3)return false;
    let sum=0;
    for(let j=0;j<3;j++){
      const b=h.bands[j];
      if(!object(b)||b.band!==["0-49","50-74","75-100"][j]||!validAggregate(b)||!count(b.count))return false;
      sum+=b.count;
    }
    return sum===h.matured;
  });
}
const pp=(n:number|null)=>n===null?"Unavailable":`${n>0?"+":""}${n.toFixed(2)} pp`;
const pct=(n:number|null)=>n===null?"Unavailable":`${n>0?"+":""}${n.toFixed(2)}%`;
const utc=(stamp:string|null)=>stamp===null?"None yet":`${stamp.slice(0,10)} ${stamp.slice(11,16)} UTC`;

export function ScoreValidationPanel({result,archiveStatus}:{result:ScoreValidationResult|null;archiveStatus:ArchiveStatus}) {
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm font-semibold">Five-factor composite score audit</p>
      <span className="badge" data-status="unavailable">Not validated</span>
    </div>
    {archiveStatus==="unchecked"&&<p className="muted text-sm">Load the dated archive and check whether any future review windows have completed. No history is reconstructed.</p>}
    {archiveStatus==="empty"&&<p className="muted text-sm"><strong>No archived scores yet.</strong> An eligible daily capture and subsequent completed sessions are required before there are measurable outcomes.</p>}
    {archiveStatus==="unavailable"&&<p className="muted text-sm"><strong>Archive unavailable.</strong> Storage or evaluation could not confirm the evidence. No outcomes are assumed.</p>}
    {archiveStatus==="stored"&&result&&<>
      <div className="grid gap-2 grid-cols-2 sm:grid-cols-4">
        {[["Archived sessions",result.archiveCount],["Scored observations",result.scoredObservations],["Unscored observations",result.unscoredObservations],["Rejected records",result.invalidArchives]].map(([label,value])=>
          <div key={label} className="rounded-lg border border-[var(--line)] p-3"><p className="muted text-xs">{label}</p><p className="font-semibold tabular-nums">{value}</p></div>)}
      </div>
      <p className="muted text-sm">First capture: {utc(result.firstCapturedAt)}. Latest capture: {utc(result.lastCapturedAt)}. Price evidence: {result.priceEvidence==="available"?"available for matching":"unavailable"}.</p>
      {result.horizons.map(h=><details key={h.sessions} className="rounded-lg border border-[var(--line)] p-3 space-y-3" open={h.sessions===5}>
        <summary className="font-semibold cursor-pointer">{h.sessions} observed-session intervals</summary>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[["Measured",h.matured],["Pending",h.pending],["Unavailable",h.unavailable],["Mean excess vs SPY",pp(h.meanExcessReturn)]].map(([label,value])=><div key={label}><p className="muted text-xs">{label}</p><p className="font-semibold tabular-nums">{value}</p></div>)}
        </div>
        {h.matured>0?<div className="overflow-x-auto" role="region" aria-label={`${h.sessions}-session score-band outcome comparison`} tabIndex={0}>
          <table className="data-table">
            <thead><tr><th>Archived score</th><th>Measured</th><th>Avg. stock return</th><th>Avg. SPY return</th><th>Avg. excess</th><th>Beat SPY</th></tr></thead>
            <tbody>{h.bands.map(b=><tr key={b.band}><th scope="row">{b.band}</th><td>{b.count}</td><td>{pct(b.meanReturn)}</td><td>{pct(b.meanBenchmarkReturn)}</td><td>{pp(b.meanExcessReturn)}</td><td>{b.count?b.positiveExcessCount+" of "+b.count:"Unavailable"}</td></tr>)}</tbody>
          </table></div>:<p className="muted text-sm">No matched, mature observations to compare yet.</p>}
        <p className="muted text-xs">{h.distinctCaptureSessions} distinct capture sessions and {h.distinctSymbols} symbols have measurable outcomes. {h.sampleStatus==="insufficient"?"Coverage threshold not met.":"Descriptive coverage threshold met, not an investment validation."}</p>
      </details>)}
    </>}
    <p className="muted text-sm">Each observed outcome starts at the first completed close after the capture date in New York. It ends after 5 or 20 additional matched observed-session intervals; SPY and stock returns use the same later split-adjusted dataset. The captured score is never replaced with current news or financial statements.</p>
    <p className="muted text-xs">Coverage targets per window: 100 measured pairs, 20 distinct capture sessions, 5 symbols, and at least 20 in both the 75–100 and below-75 groups. Outcomes overlap and repeated symbols are not independent. Returns exclude dividends, fees and currency movements. Market-calendar completeness and survivorship-free universe coverage remain unverified. Descriptive results are not proof of predictive ability, an investable edge or strategy returns.</p>
  </div>;
}

export function ScoreValidation() {
  const [archiveStatus,setArchiveStatus]=useState<ArchiveStatus>("unchecked");
  const [result,setResult]=useState<ScoreValidationResult|null>(null);
  const [loading,setLoading]=useState(false);
  async function load(){
    if(loading)return;
    setLoading(true);setResult(null);setArchiveStatus("unchecked");
    try{
      const response=await fetch("/api/studio/validation",{cache:"no-store",credentials:"same-origin",redirect:"error",signal:AbortSignal.timeout(57_000)});
      const text=await response.text();
      if(text.length>65_536)throw new Error();
      const data:unknown=JSON.parse(text);
      if(!response.ok||!object(data))throw new Error();
      if(data.archiveStatus==="stored"&&isScoreValidationSummary(data.result)&&data.result.archiveCount>0){
        setResult(data.result);setArchiveStatus("stored");
      }else if(data.archiveStatus==="empty"&&data.result===null)setArchiveStatus("empty");
      else setArchiveStatus("unavailable");
    }catch{setArchiveStatus("unavailable");}
    finally{setLoading(false);}
  }
  return <section className="panel p-5 space-y-4" aria-labelledby="prospective-score-title">
    <div className="flex flex-wrap justify-between items-start gap-3">
      <div><p className="eyebrow">Future observation audit</p><h2 id="prospective-score-title" className="text-xl font-semibold">Does the research score hold up?</h2></div>
      <button type="button" className="control" onClick={()=>void load()} disabled={loading}>{loading?"Checking archive...":"Check observed results"}</button>
    </div>
    {loading?<p role="status" className="muted text-sm">Checking the archive and later price evidence. No orders are submitted.</p>:<ScoreValidationPanel result={result} archiveStatus={archiveStatus}/>}
  </section>;
}
