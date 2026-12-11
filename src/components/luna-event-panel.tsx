"use client";
import {useEffect,useRef,useState} from 'react';
import type {TokenPeriod} from '../lib/studio/luna-usage';
import type {LunaReport} from '../lib/studio/luna';
import type {PeerVerificationRun} from '../lib/studio/types';
type Scan={screened:number;eligible:number;skipped:number;alreadyReviewed:number;reviewed:number;requests:number;deferred:number;rankings:{symbol:string;score:number|null}[]};
type Reading={scan?:Scan;status:string;reason?:string;dayUsed?:number|null;monthUsed?:number|null;dayTokens?:TokenPeriod;monthTokens?:TokenPeriod;reports?:LunaReport[]};
export function LunaEventPanel({checkedAt,active,peerVerification}:{checkedAt:number|null;active:boolean;peerVerification?:PeerVerificationRun}){
 const [reading,setReading]=useState<Reading>({status:'waiting'});
 const [busy,setBusy]=useState(false);
 const attempted=useRef(false);
 const [hasAttempted,setHasAttempted]=useState(false);
 const [diagnostic,setDiagnostic]=useState('');
 async function diagnose(){
  setDiagnostic('checking');
  try{const r=await fetch('/api/account/research/luna?check=model',{cache:'no-store',credentials:'same-origin'});const data=await r.json();setDiagnostic(typeof data.status==='string'?data.status:'unavailable');}catch{setDiagnostic('unavailable')}
 }
 useEffect(()=>{
  const controller=new AbortController();
  fetch('/api/account/research/luna',{cache:'no-store',credentials:'same-origin',signal:controller.signal}).then(async r=>{if(r.ok)setReading(await r.json());else setReading({status:'unavailable'})}).catch(()=>{if(!controller.signal.aborted)setReading({status:'unavailable'})});
  return ()=>controller.abort();
 },[]);
 async function run(mode:'manual'|'verification'='manual'){
  if(attempted.current||reading.status!=='ready'||(mode==='manual'&&(!active||checkedAt===null)))return;
  attempted.current=true;setHasAttempted(true);setBusy(true);
  try{
   const r=await fetch('/api/account/research/luna',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'x-radar-luna-mode':mode}});
   setReading(r.ok?await r.json():{status:'unavailable'});
  }catch{setReading({status:'unavailable'})}finally{setBusy(false)}
 }
 return <section id="ai-verification" className="panel space-y-3 p-4" aria-label="Optional AI research contributor">
 <div className="flex flex-wrap justify-between gap-2"><h2 className="font-semibold">GPT-6 Luna · Research contributor</h2><span className="badge">{reading.status==='disabled'?'Disabled':reading.status==='waiting'?'Waiting':reading.status==='unavailable'?'Unavailable':'Optional AI'}</span></div>
 <p className="muted text-sm">Interprets selected publisher reports and the item lists of recent official SEC 8-K filings, not verified events or price predictions. No private portfolio information is sent. AI suggestions do not directly set scores; independently verified evidence can update valuation.</p>
 <p className="muted text-sm">Automatic daily screening checks the top 15 ranked companies, prioritizes material news, and groups unresolved evidence gaps. Refreshing does not use OpenAI.</p>
 <button type="button" className="control" disabled={busy||reading.status!=='ready'||!active||checkedAt===null||hasAttempted} onClick={()=>run('manual')}>{busy?'Analyzing…':'Analyze one news event'}</button>
 <button type="button" className="control" disabled={busy||reading.status!=='ready'||hasAttempted} onClick={()=>run('verification')}>{busy?'Analyzing…':'Review top 15 shortlist stocks'}</button>
 {reading.status==='already-reviewed'&&<p role="status" className="muted text-sm">Eligible evidence already reviewed; no new request needed.</p>}
 {reading.scan&&<div className="rounded-xl border border-[var(--line)] p-3 space-y-1" aria-label="Shortlist screening results"><h3 className="font-semibold text-sm">Top 15 screening result</h3><p className="text-sm">{reading.scan.screened} screened · {reading.scan.skipped} sufficient evidence · {reading.scan.eligible} flagged · {reading.scan.alreadyReviewed} previously reviewed · {reading.scan.reviewed} newly reviewed · {reading.scan.deferred} unresolved/deferred · {reading.scan.requests} AI requests</p><p className="muted text-xs">Scores before review: {reading.scan.rankings.map(r=>r.symbol+' '+r.score+'/100').join(' · ')||'No eligible ranking'}. AI does not alter scores without verified evidence.</p></div>}
 {reading.status==='no-events'&&<p role="status" className="muted text-sm">No eligible fresh evidence to review.</p>}
 {reading.status==='no-permit'&&<p role="status" className="muted text-sm">No unused eligible issue or budget available.</p>}
 <button type="button" className="control" disabled={diagnostic==='checking'||busy} onClick={diagnose}>Check AI model access (no inference)</button>
 {diagnostic&&<p role="status" className="text-sm">Model check: {diagnostic}</p>}
 {reading.reason&&<p className="text-sm">Failure reason: {reading.reason}</p>}
 {reading.dayUsed!=null&&<p className="text-sm">Daily attempts: {reading.dayUsed}/20 · Monthly: {reading.monthUsed}/600 · UTC reset</p>}
 {(reading.dayTokens||reading.monthTokens)&&<div className="rounded-xl border border-[var(--line)] p-3 space-y-2" aria-label="Shared AI token usage"><h3 className="font-semibold text-sm">AI token usage · all news and shortlist reviews</h3><div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{([['Today',reading.dayTokens],['This month',reading.monthTokens]] as const).map(([label,t])=>t&&<div key={label}><p className="muted text-xs">{label} · UTC</p><p className="font-semibold">{t.knownAttempts===0&&t.unknownAttempts>0?'Unavailable':(t.input+t.output).toLocaleString('en-KE')+' tokens'}{t.unknownAttempts>0&&t.knownAttempts>0?' recorded':''}</p><p className="muted text-xs">{t.knownAttempts>0||t.unknownAttempts===0?('Input '+t.input.toLocaleString('en-KE')+' · Output '+t.output.toLocaleString('en-KE')):'Token counts not captured'}</p><p className="muted text-xs">{t.knownAttempts} measured · {t.unknownAttempts} unknown attempts</p></div>)}</div><p className="muted text-xs">Provider-reported counts only. Refreshing and model-access checks do not consume inference tokens.</p></div>}
 {peerVerification&&<section aria-label="Independent peer verification diagnostics" className="rounded-xl border border-[var(--line)] p-3 space-y-2"><h3 className="font-semibold">Independent peer verification diagnostics</h3><p className="muted text-xs">No OpenAI requests. Last check: {new Date(peerVerification.checkedAt).toLocaleString('en-KE',{timeZone:'Africa/Nairobi'})} EAT. {peerVerification.status}</p>{peerVerification.companies.length?peerVerification.companies.map(c=><details key={c.symbol} open><summary className="text-sm font-semibold">{c.symbol}: {c.reason}</summary><ul className="space-y-1 pl-3">{c.peers.map(p=><li key={p.symbol} className="text-sm">{p.symbol} · {p.status} · {p.reason}{p.issuerSic&&p.peerSic&&` · SEC SIC ${p.issuerSic} / ${p.peerSic}`}{p.focalFiscal&&p.peerFiscal&&` · FY ${p.focalFiscal} / ${p.peerFiscal}`}{p.peerPe!=null&&` · P/E ${p.peerPe.toFixed(1)}`}</li>)}</ul></details>):<p className="muted text-sm">No current saved peer suggestions to check.</p>}</section>}
 {reading.reports?.length?<ul className="space-y-3">{reading.reports.map(r=><li key={r.key} className="rounded-xl border border-[var(--line)] p-3 space-y-1"><p className="muted text-xs">{r.symbols.join(', ')} · {new Date(r.publishedAt).toLocaleString('en-KE',{timeZone:'Africa/Nairobi'})} EAT</p><h3 className="font-semibold">{r.headline}</h3>{r.source&&<p className="muted text-xs">Evidence source: {r.source}</p>}{r.kind==='verification'&&<p className="muted text-xs">AI evidence review · suggestions only; see independent peer checks for verification results.</p>}<p><strong>{r.kind==='verification'?'Evidence gaps:':'Possible impact:'}</strong> {r.impact}</p><p><strong>Risk:</strong> {r.risk}</p>{/future date|in the future/i.test([r.impact,r.risk,r.question].join(' '))&&new Date(r.publishedAt)<=new Date(r.generatedAt)&&<p className="muted text-xs">Date correction: this source was published before the analysis timestamp. Treat any contrary AI statement as incorrect.</p>}<p><strong>Verify:</strong> {r.question}</p></li>)}</ul>:<p className="muted text-sm">No AI draft available.</p>}
 </section>;
}
