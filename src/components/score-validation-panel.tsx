"use client";

import { useState } from "react";
import {archiveWeekdaySpan,meetsScoreCoverage,DURABLE_SCORE_ARCHIVE_RETAINED_SESSIONS,DURABLE_SCORE_HORIZONS,type ScoreRubric,SCORE_ARCHIVE_RETAINED_SESSIONS,SCORE_ARCHIVE_MAX_COMPANIES,SCORE_COVERAGE_TARGETS,type ScoreValidationResult,type ScoreHorizonResult} from "../lib/studio/score-validation";
import type {BackfillSummary} from "../lib/studio/score-backfill-audit";

type ArchiveStatus="unchecked"|"empty"|"stored"|"unavailable";
const object=(v:unknown):v is Record<string,unknown>=>typeof v==="object"&&v!==null&&!Array.isArray(v);
const count=(v:unknown):v is number=>typeof v==="number"&&Number.isInteger(v)&&v>=0&&v<=8800;
const timestamp=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(v)&&Number.isFinite(Date.parse(v));
function validAggregate(v:Record<string,unknown>) {
  if(!count(v.count)||!count(v.positiveExcessCount)||v.positiveExcessCount>v.count)return false;
  return ["meanReturn","meanBenchmarkReturn","meanExcessReturn"].every(k=>v.count===0?v[k]===null:typeof v[k]==="number"&&Number.isFinite(v[k])&&Math.abs(v[k] as number)<=1.1e6);
}

/** A malformed summary cannot become visible performance evidence. */
export function isScoreValidationSummary(v:unknown):v is ScoreValidationResult {
  if(!object(v)||v.version!==1||(v.rubric!=="five-factor-v1"&&v.rubric!=="durable-v2.2")||v.compositeValidated!==false||v.liveExecution!==false||
      !["pending","descriptive-only","unavailable"].includes(String(v.status))||
      !["available","unavailable","not-needed"].includes(String(v.priceEvidence))||
      !count(v.archiveCount)||v.archiveCount>(v.rubric==="durable-v2.2"?DURABLE_SCORE_ARCHIVE_RETAINED_SESSIONS:SCORE_ARCHIVE_RETAINED_SESSIONS)||!count(v.invalidArchives)||v.invalidArchives>220||
      !count(v.scoredObservations)||!count(v.unscoredObservations)||v.scoredObservations+v.unscoredObservations>v.archiveCount*SCORE_ARCHIVE_MAX_COMPANIES||
      v.scoredObservations+v.unscoredObservations<v.archiveCount||
      (v.archiveCount===0?(v.firstCapturedAt!==null||v.lastCapturedAt!==null):(!timestamp(v.firstCapturedAt)||!timestamp(v.lastCapturedAt)||Date.parse(v.firstCapturedAt)>Date.parse(v.lastCapturedAt)))||
      !Array.isArray(v.horizons)||v.horizons.length!==(v.rubric==="durable-v2.2"?5:2))return false;
  const total=v.scoredObservations, archiveCount=v.archiveCount;
  if((total===0)!==(v.priceEvidence==="not-needed"))return false;
  const validDay=(d:unknown):d is string=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
  if(v.priceEvidence==="available"?(!validDay(v.priceAsOf)||!timestamp(v.priceRetrievedAt)||v.priceRetrievedAt.slice(0,10)<v.priceAsOf):(v.priceAsOf!==null||v.priceRetrievedAt!==null))return false;
  const c=v.captureCoverage;
  if(!object(c)||!count(c.distinctSymbols)||c.distinctSymbols>total+v.unscoredObservations||
      !count(c.distinctScoredSymbols)||c.distinctScoredSymbols>total||c.distinctScoredSymbols>c.distinctSymbols||
      (c.distinctScoredSymbols===0)!==(total===0)||(archiveCount===0)!==(c.distinctSymbols===0)||
      !count(c.newsAvailableSessions)||c.newsAvailableSessions>archiveCount||(total>0&&c.newsAvailableSessions===0)||
      !count(c.underReviewObservations)||!count(c.insufficientObservations)||c.underReviewObservations+c.insufficientObservations!==v.unscoredObservations)return false;
  if(archiveCount===0){
    if(c.firstSession!==null||c.lastSession!==null||c.weekdaysInRange!==0||c.weekdaysWithoutCapture!==0)return false;
  }else{
    if(!validDay(c.firstSession)||!validDay(c.lastSession))return false;
    const span=archiveWeekdaySpan(c.firstSession,c.lastSession);
    if(span<archiveCount||c.weekdaysInRange!==span||c.weekdaysWithoutCapture!==span-archiveCount)return false;
  }
  const bandArchived:number[]=[];
  return v.horizons.every((h,i)=>{
    if(!object(h)||h.sessions!==(v.rubric==="durable-v2.2"?DURABLE_SCORE_HORIZONS:[5,20])[i]||!validAggregate(h)||!count(h.matured)||h.matured!==h.count||!count(h.pending)||!count(h.unavailable)||
      h.matured+h.pending+h.unavailable!==total||!count(h.distinctCaptureSessions)||h.distinctCaptureSessions>archiveCount||h.distinctCaptureSessions>h.matured||
      !count(h.distinctSymbols)||h.distinctSymbols>(c.distinctScoredSymbols as number)||h.distinctSymbols>h.matured||
      (h.matured===0)!==(h.distinctSymbols===0)||(h.matured===0)!==(h.distinctCaptureSessions===0)||
      (v.priceEvidence!=="available"&&(h.matured!==0||h.pending!==0))||!Array.isArray(h.bands)||h.bands.length!==3)return false;
    let sum=0, pending=0, unavailable=0, positive=0;
    for(let j=0;j<3;j++){
      const b=h.bands[j];
      if(!object(b)||b.band!==["0-49","50-74","75-100"][j]||!validAggregate(b)||!count(b.count)||!count(b.archived)||!count(b.pending)||!count(b.unavailable)||
        !count(b.positiveExcessCount)||b.archived!==b.count+b.pending+b.unavailable)return false;
      if(i===0)bandArchived.push(b.archived);else if(b.archived!==bandArchived[j])return false;
      sum+=b.count;pending+=b.pending;unavailable+=b.unavailable;positive+=b.positiveExcessCount;
    }
    const threshold=meetsScoreCoverage({count:h.matured,distinctCaptureSessions:h.distinctCaptureSessions,distinctSymbols:h.distinctSymbols,bands:h.bands as ScoreHorizonResult["bands"]});
    return h.sampleStatus===(threshold?"descriptive-threshold-met":"insufficient")&&sum===h.matured&&pending===h.pending&&unavailable===h.unavailable&&positive===h.positiveExcessCount;
  });
}
const pp=(n:number|null)=>n===null?"Unavailable":`${n>0?"+":""}${n.toFixed(2)} pp`;
const pct=(n:number|null)=>n===null?"Unavailable":`${n>0?"+":""}${n.toFixed(2)}%`;
const utc=(stamp:string|null)=>stamp===null?"None yet":`${stamp.slice(0,10)} ${stamp.slice(11,16)} UTC`;

function CoverageTargets({h}:{h:ScoreHorizonResult}) {
  const t=SCORE_COVERAGE_TARGETS;
  const targets=[["Measured pairs",h.matured,t.measured],["Distinct capture sessions",h.distinctCaptureSessions,t.captureSessions],
    ["Distinct symbols",h.distinctSymbols,t.symbols],["Measured scores 75–100",h.bands[2].count,t.highBand],
    ["Measured scores below 75",h.bands[0].count+h.bands[1].count,t.lowerBands]] as const;
  return <div className="rounded-lg bg-[var(--surface)] p-3 space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="font-semibold text-sm">Minimum evidence coverage</p>
      <span className="badge" data-status={h.sampleStatus==="insufficient"?"partial":"ok"}>{h.sampleStatus==="insufficient"?"Coverage threshold not met":"Descriptive coverage threshold met"}</span>
    </div>
    <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3">
      {targets.map(([label,current,target])=><div key={label}>
        <p className="flex justify-between items-center gap-2 text-xs"><span className="muted">{label}</span><span className="font-semibold tabular-nums">{current} / {target}</span></p>
        <progress aria-label={label} value={Math.min(current,target)} max={target} className="block h-2 w-full accent-[var(--accent)]"/>
      </div>)}
    </div>
    <p className="muted text-xs">These targets describe how much evidence is available, not whether the score can predict returns.</p>
  </div>;
}

export function ScoreValidationPanel({result,archiveStatus,rubric=result?.rubric??"five-factor-v1"}:{result:ScoreValidationResult|null;archiveStatus:ArchiveStatus;rubric?:ScoreRubric}) {
  const c=result?.captureCoverage;
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm font-semibold">{rubric==="durable-v2.2"?"Durable v2.2 score audit":"Five-factor composite score audit"}</p>
      <span className="badge" data-status="unavailable">Not validated</span>
    </div>
    {archiveStatus==="unchecked"&&<p className="muted text-sm">Load the dated archive and check whether any future review windows have completed. No history is reconstructed.</p>}
    {archiveStatus==="empty"&&<div className="rounded-lg border border-[var(--line)] p-3 space-y-2">
      <p className="font-semibold">No archived scores yet.</p>
      <p className="text-2xl font-semibold tabular-nums">0 retained sessions</p>
      <p className="muted text-sm">Collection needs an eligible daily capture of a confirmed prior US session. Measured outcomes require later completed sessions and matching price evidence. No historical scores are backfilled, and no date for sufficient coverage can be promised.</p>
      <p className="muted text-xs">The first objective is collecting a genuine dated score. The audit will compare later outcomes after 5 and 20 observed-session intervals.</p>
    </div>}
    {archiveStatus==="unavailable"&&<p className="muted text-sm"><strong>Archive unavailable.</strong> Storage could not confirm the evidence. Its contents and outcomes are unknown, not zero.</p>}
    {archiveStatus==="stored"&&result&&c&&<>
      <p className="text-sm" data-testid="audit-progress"><b>Progress toward a verdict:</b> {Math.min(result.archiveCount,SCORE_COVERAGE_TARGETS.captureSessions)} of {SCORE_COVERAGE_TARGETS.captureSessions} saved days, {Math.min(result.scoredObservations,SCORE_COVERAGE_TARGETS.measured)} of {SCORE_COVERAGE_TARGETS.measured} scored observations, {Math.min(c.distinctScoredSymbols,SCORE_COVERAGE_TARGETS.symbols)} of {SCORE_COVERAGE_TARGETS.symbols} companies. One day is added after each trading session. The short checks can be judged first; the 90- and 180-session checks need months. &ldquo;Not validated&rdquo; means not enough evidence yet, not a failed test.</p>
      <div className="grid gap-2 grid-cols-2 sm:grid-cols-4">
        {[["Archived sessions",result.archiveCount],["Scored observations",result.scoredObservations],["Unscored observations",result.unscoredObservations],["Rejected records",result.invalidArchives]].map(([label,value])=>
          <div key={label} className="rounded-lg border border-[var(--line)] p-3"><p className="muted text-xs">{label}</p><p className="font-semibold tabular-nums">{value}</p></div>)}
      </div>
      <div className="rounded-lg border border-[var(--line)] p-3 space-y-2">
        <p className="font-semibold text-sm">Collection coverage</p>
        <p className="muted text-sm">Retained US session dates: {c.firstSession??"None yet"} to {c.lastSession??"None yet"}. First capture: {utc(result.firstCapturedAt)}. Latest capture: {utc(result.lastCapturedAt)}.</p>
        <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {[
            ["Distinct symbols captured",c.distinctSymbols],
            ["Distinct symbols scored",c.distinctScoredSymbols],
            ["Captures with fresh news",c.newsAvailableSessions+" / "+result.archiveCount],
            ["Under review (no score)",c.underReviewObservations],
            ["Insufficient evidence (no score)",c.insufficientObservations],
            ["Weekdays without a capture",c.weekdaysWithoutCapture+" / "+c.weekdaysInRange],
          ].map(([label,value])=><div key={label}><dt className="muted text-xs">{label}</dt><dd className="font-semibold tabular-nums">{value}</dd></div>)}
        </dl>
        <p className="muted text-xs">Weekdays without a capture counts weekdays in the retained date range only. It includes possible US market holidays, skipped sessions and missing evidence. It is not a count of failed trading-session captures.</p>
        {result.scoredObservations===0&&<p className="muted text-sm">No scored observations were retained. The outcome audit does not request prices until a genuine score exists.</p>}
      </div>
      <p className="muted text-sm">{result.priceEvidence==="available"?<>Later price evidence: Alpaca IEX daily, split-adjusted. As of {result.priceAsOf}; retrieved {utc(result.priceRetrievedAt)}.</>:result.priceEvidence==="not-needed"?"Later price evidence is not needed yet.":"Later price evidence is unavailable. Your captured scores still count, but their maturity and returns cannot be confirmed."}</p>
      {result.horizons.map(h=><details key={h.sessions} className="rounded-lg border border-[var(--line)] p-3 space-y-3" open={h.sessions===5}>
        <summary className="font-semibold cursor-pointer">{h.sessions} observed-session intervals</summary>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[["Measured",h.matured],["Pending",h.pending],["Unavailable",h.unavailable],["Mean excess vs SPY",pp(h.meanExcessReturn)]].map(([label,value])=><div key={label}><p className="muted text-xs">{label}</p><p className="font-semibold tabular-nums">{value}</p></div>)}
        </div>
        <CoverageTargets h={h}/>
        <div className="overflow-x-auto" role="region" aria-label={`${h.sessions}-session score-band outcome comparison`} tabIndex={0}>
          <table className="data-table">
            <caption className="text-left text-sm font-semibold pb-2">Score band coverage and measured outcomes</caption>
            <thead><tr><th>Archived score</th><th>Captured</th><th>Measured</th><th>Pending</th><th>Unavailable</th><th>Avg. stock return</th><th>Avg. SPY return</th><th>Avg. excess</th><th>Beat SPY</th></tr></thead>
            <tbody>{h.bands.map(b=><tr key={b.band}><th scope="row">{b.band}</th><td>{b.archived}</td><td>{b.count}</td><td>{b.pending}</td><td>{b.unavailable}</td><td>{pct(b.meanReturn)}</td><td>{pct(b.meanBenchmarkReturn)}</td><td>{pp(b.meanExcessReturn)}</td><td>{b.count?b.positiveExcessCount+" of "+b.count:"Unavailable"}</td></tr>)}</tbody>
          </table>
        </div>
        {h.matured===0&&<p className="muted text-sm">No matched, mature observations to compare yet.</p>}
        <p className="muted text-xs">Pending means the full future window has not yet been observed. Unavailable means the required evidence or maturity could not be confirmed. Measurements compare stocks with SPY, a broad US market ETF, and exclude the unavailable and pending observations.</p>
      </details>)}
    </>}
    <p className="muted text-sm">Each observed outcome starts at the first completed close after the capture date in New York. It ends after {rubric==="durable-v2.2"?"1, 5, 30, 90 or 180":"5 or 20"} additional matched observed-session intervals; SPY and stock returns use the same later split-adjusted dataset. The captured score is never replaced with current news or financial statements.</p>
    <p className="muted text-xs">Minimum coverage per window: {SCORE_COVERAGE_TARGETS.measured} measured pairs, {SCORE_COVERAGE_TARGETS.captureSessions} distinct capture sessions, {SCORE_COVERAGE_TARGETS.symbols} symbols, and at least {SCORE_COVERAGE_TARGETS.highBand} measured 75–100 scores plus {SCORE_COVERAGE_TARGETS.lowerBands} measured below-75 scores.</p>
    <p className="muted text-xs">{rubric==="durable-v2.2"?"This archive measures Durable v2.2 only. Earlier versions are excluded.":"This archive measures the legacy five-factor-v1 model only. Durable v2, v2.1 and v2.2 scores are not mixed into these observations; validation of the new model requires a separate archive."}</p><p className="muted text-xs">The archive retains at most the {rubric==="durable-v2.2"?DURABLE_SCORE_ARCHIVE_RETAINED_SESSIONS:SCORE_ARCHIVE_RETAINED_SESSIONS} most recent captured sessions, not a permanent history. Outcome returns are computed when you check, not stored forever; older results may become unavailable or leave the retained window. Outcomes overlap and repeated symbols are not independent. Returns exclude dividends, fees and currency movements. Market-calendar completeness and survivorship-free universe coverage remain unverified. Descriptive results are not proof of predictive ability, an investable edge or strategy returns.</p>
  </div>;
}

const DERIVED_LABELS:Record<string,string>={capex:"capital spending filed under another tag",revenueConflict:"revenue where two tags disagreed, first tag used",liabilities:"total liabilities as liabilities-and-equity less equity",shares:"share count from weighted diluted shares",netIncome:"net income from total profit or loss"};
/** Separate from the live audit above: its result can never change the live "Not validated" status. */
export function ReconstructedHistory() {
  const [state,setState]=useState<{status:"unchecked"|"loading"|"empty"|"unavailable"}|{status:"stored";summary:BackfillSummary}>({status:"unchecked"});
  async function load(){
    setState({status:"loading"});
    try{
      const data:unknown=await (await fetch("/api/studio/score-backfill",{cache:"no-store",credentials:"same-origin",redirect:"error",signal:AbortSignal.timeout(30_000)})).json();
      const s=object(data)&&data.status==="stored"&&object(data.summary)&&data.summary.reconstructed===true&&Array.isArray(data.summary.horizons)?data.summary as BackfillSummary:null;
      setState(s?{status:"stored",summary:s}:{status:object(data)&&data.status==="empty"?"empty":"unavailable"});
    }catch{setState({status:"unavailable"});}
  }
  return <div className="rounded-lg border border-dashed border-[var(--line)] p-4 space-y-3" aria-labelledby="reconstructed-title">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p id="reconstructed-title" className="text-sm font-semibold">Reconstructed history (not live)</p>
      <span className="badge" data-status="unavailable">Reconstructed, not validation</span>
    </div>
    <p className="muted text-sm">Month-end Durable v2.2 scores rebuilt for 2019 onward, using only SEC figures filed on or before each date and prices up to that date. News checks and 8-K reviews cannot be rebuilt, so they are skipped. The 13 stocks were picked in 2026 because they are large today, and failed or delisted companies are missing, so these results lean optimistic. Prices are dividend-adjusted (Stooq), unlike the live audit.</p>
    {state.status==="unchecked"||state.status==="loading"?<button type="button" className="control" onClick={()=>void load()} disabled={state.status==="loading"}>{state.status==="loading"?"Loading...":"Show reconstructed history"}</button>:null}
    {state.status==="empty"&&<p className="muted text-sm">No reconstructed history has been saved yet.</p>}
    {state.status==="unavailable"&&<p className="muted text-sm">Reconstructed history could not be read or failed its checks.</p>}
    {state.status==="stored"&&<>
      {Object.keys(state.summary.derivations??{}).length>0&&<p className="muted text-xs">Where a company does not file a figure under the expected name, it was worked out from the same filing: {Object.entries(DERIVED_LABELS).flatMap(([kind,label])=>{const who=Object.entries(state.summary.derivations).filter(([,k])=>k.includes(kind)).map(([symbol])=>symbol);return who.length?[`${label} (${who.join(", ")})`]:[];}).join("; ")}. Live scores do not do this.</p>}
      <p className="muted text-sm">{state.summary.sessions} month-ends, {state.summary.firstSession} to {state.summary.lastSession}. {state.summary.scored} scored, {state.summary.unscored} unscored. Built {utc(state.summary.generatedAt)}.</p>
      <div className="overflow-x-auto" role="region" aria-label="Reconstructed score outcomes by window" tabIndex={0}>
        <table className="data-table">
          <caption className="text-left text-sm font-semibold pb-2">Same coverage rule as the live audit</caption>
          <thead><tr><th>Window (sessions)</th><th>Measured</th><th>Months</th><th>Symbols</th><th>75–100</th><th>Below 75</th><th>Avg. excess vs SPY</th><th>75–100 excess</th><th>Below 75 excess</th><th>Coverage</th></tr></thead>
          <tbody>{state.summary.horizons.map(h=>{const [a,b,c]=h.bands;const low=a.count+b.count;const lowExcess=low?((a.meanExcessReturn??0)*a.count+(b.meanExcessReturn??0)*b.count)/low:null;
            return <tr key={h.sessions}><th scope="row">{h.sessions}</th><td>{h.count}</td><td>{h.distinctCaptureSessions}</td><td>{h.distinctSymbols}</td><td>{c.count}</td><td>{low}</td><td>{pp(h.meanExcessReturn)}</td><td>{pp(c.meanExcessReturn)}</td><td>{pp(lowExcess)}</td><td>{h.coverageMet?"Met (reconstructed)":"Not met"}</td></tr>;})}</tbody>
        </table>
      </div>
      <p className="muted text-xs">Monthly windows overlap and the same stocks repeat, so the rows are not independent. Meeting the coverage rule here shows only that enough reconstructed data exists. It is not proof that the score predicts returns, and it does not change the live status.</p>
    </>}
  </div>;
}

export function ScoreValidation() {
  const [archiveStatus,setArchiveStatus]=useState<ArchiveStatus>("unchecked");
  const [result,setResult]=useState<ScoreValidationResult|null>(null);
  const [loading,setLoading]=useState(false);
  const [rubric,setRubric]=useState<ScoreRubric>("durable-v2.2");
  async function load(){
    if(loading)return;
    setLoading(true);setResult(null);setArchiveStatus("unchecked");
    try{
      const response=await fetch("/api/studio/validation"+(rubric==="five-factor-v1"?"?model=legacy":""),{cache:"no-store",credentials:"same-origin",redirect:"error",signal:AbortSignal.timeout(57_000)});
      const text=await response.text();
      if(text.length>65_536)throw new Error();
      const data:unknown=JSON.parse(text);
      if(!response.ok||!object(data))throw new Error();
      if(data.archiveStatus==="stored"&&isScoreValidationSummary(data.result)&&data.result.archiveCount>0&&data.result.rubric===rubric){
        setResult(data.result);setArchiveStatus("stored");
      }else if(data.archiveStatus==="empty"&&data.result===null)setArchiveStatus("empty");
      else setArchiveStatus("unavailable");
    }catch{setArchiveStatus("unavailable");}
    finally{setLoading(false);}
  }
  return <section className="panel p-5 space-y-4" aria-labelledby="prospective-score-title">
    <div className="flex flex-wrap justify-between items-start gap-3">
      <div><p className="eyebrow">Future observation audit</p><h2 id="prospective-score-title" className="text-xl font-semibold">Does the research score hold up?</h2></div>
      <select aria-label="Research model" className="control" value={rubric} disabled={loading} onChange={e=>{setRubric(e.target.value==="five-factor-v1"?"five-factor-v1":"durable-v2.2");setResult(null);setArchiveStatus("unchecked")}}><option value="durable-v2.2">Durable v2.2</option><option value="five-factor-v1">Legacy model</option></select>
      <button type="button" className="control" onClick={()=>void load()} disabled={loading}>{loading?"Checking archive...":"Check observed results"}</button>
    </div>
    {loading?<p role="status" className="muted text-sm">Checking the archive and later price evidence. No orders are submitted.</p>:<ScoreValidationPanel result={result} archiveStatus={archiveStatus} rubric={rubric}/>}
    {rubric==="durable-v2.2"&&<ReconstructedHistory/>}
  </section>;
}
